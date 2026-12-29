//
//  TrackPlayerHeadLoader.swift
//  NitroPlayer
//
//  Pocket's: the app keeps the first seconds of songs up next and of some it played
//  (`extraPayload.pocketHead`). Such a song starts from them at once, while the rest streams.
//
//  Like TrackPlayerRedirectResolver, this gives the asset a sentinel URL scheme so AVFoundation
//  asks this resource-loader delegate for its bytes. The delegate answers from the head's file
//  as far as it goes, and from the server past it.
//

import AVFoundation
import Foundation
import UniformTypeIdentifiers

/// A stream's first `bytes`, kept on the phone by the app. The server's file is the one they came
/// from if it's as long and last changed by `since`, in milliseconds.
final class TrackHead {
  let path: String
  let bytes: Int64
  let totalBytes: Int64
  /// Touched only on the loader's queue.
  var since: Double

  init(path: String, bytes: Int64, totalBytes: Int64, since: Double) {
    self.path = path
    self.bytes = bytes
    self.totalBytes = totalBytes
    self.since = since
  }

  /// The type AVFoundation parses the file as, which the app's name for it tells.
  var contentType: String? {
    UTType(filenameExtension: (path as NSString).pathExtension)?.identifier
  }

  /// A head whose file is gone, as when the system clears the cache folder for room, is no head.
  var exists: Bool { FileManager.default.fileExists(atPath: path) }
}

/// The server's file isn't the one the head came from anymore, so the song has to load again
/// without it.
struct StaleHeadError: Error {}

/// One run of a stream's bytes, from the head's file and then from the server. Every call comes
/// on the loader's queue.
final class TrackHeadRead {
  /// What's compared when only the file's date changed: it holds the length and checksum of a
  /// FLAC's audio, or the index of an MP4's.
  private static let comparedBytes: Int64 = 256 * 1024

  private let head: TrackHead
  private let request: URLRequest
  private let end: Int64
  private var offset: Int64
  private let receive: (Data) -> Void
  private let finish: (Error?) -> Void
  private var comparison: URLSessionDataTask?
  private(set) var task: URLSessionDataTask?

  init(
    head: TrackHead, request: URLRequest, from offset: Int64, to end: Int64,
    receive: @escaping (Data) -> Void, finish: @escaping (Error?) -> Void
  ) {
    self.head = head
    self.request = request
    self.offset = offset
    self.end = min(end, head.totalBytes)
    self.receive = receive
    self.finish = finish
  }

  /// Sends the head's part at once, and returns whether the server has to send more: `task` is
  /// then on its way.
  func start(in session: URLSession) -> Bool {
    if offset < head.bytes, let kept = keptBytes(from: offset, to: min(end, head.bytes)) {
      offset += Int64(kept.count)
      receive(kept)
    }
    guard offset < end else {
      finish(nil)
      return false
    }
    let task = session.dataTask(with: rangeRequest(from: offset, to: end))
    self.task = task
    task.resume()
    return true
  }

  func cancel() {
    comparison?.cancel()
    task?.cancel()
  }

  /// Whether the server's answer carries the head on. A later date alone doesn't end it: Aurral
  /// makes its copies of a file again now and then, with the same bytes.
  func check(
    _ response: URLResponse, in session: URLSession, completion: @escaping (Error?) -> Void
  ) {
    guard let response = response as? HTTPURLResponse, response.statusCode == 206,
      let range = response.value(forHTTPHeaderField: "Content-Range"),
      range.hasPrefix("bytes \(offset)-")
    else {
      completion(URLError(.badServerResponse))
      return
    }
    guard range.hasSuffix("/\(head.totalBytes)") else {
      completion(dropHead())
      return
    }
    let changedAt = response.value(forHTTPHeaderField: "Last-Modified").flatMap(Self.milliseconds)
    if let changedAt, changedAt <= head.since {
      completion(nil)
      return
    }
    let length = min(head.bytes, Self.comparedBytes)
    let comparison = session.dataTask(with: rangeRequest(from: 0, to: length)) { data, response, error in
      if let error {
        completion(error)
      } else if (response as? HTTPURLResponse)?.statusCode != 206 {
        // Refused, as with an old session: it says nothing of the file
        completion(URLError(.badServerResponse))
      } else if let data, data == self.keptBytes(from: 0, to: length) {
        if let changedAt { self.head.since = changedAt }
        completion(nil)
      } else {
        completion(self.dropHead())
      }
    }
    self.comparison = comparison
    comparison.resume()
  }

  func received(_ data: Data) {
    receive(data)
  }

  func completed(_ error: Error?) {
    finish(error)
  }

  /// The app finds the file gone and forgets it, and the song's next item streams.
  private func dropHead() -> Error {
    NitroPlayerLogger.note("head out of date, dropped: at=\(offset) of=\(head.totalBytes)")
    try? FileManager.default.removeItem(atPath: head.path)
    return StaleHeadError()
  }

  private func keptBytes(from start: Int64, to end: Int64) -> Data? {
    guard let file = FileHandle(forReadingAtPath: head.path) else { return nil }
    defer { try? file.close() }
    do {
      try file.seek(toOffset: UInt64(start))
      return try file.read(upToCount: Int(end - start))
    } catch {
      return nil
    }
  }

  private func rangeRequest(from start: Int64, to end: Int64) -> URLRequest {
    var request = request
    request.setValue("bytes=\(start)-\(end - 1)", forHTTPHeaderField: "Range")
    return request
  }

  private static func milliseconds(_ httpDate: String) -> Double? {
    let format = DateFormatter()
    format.locale = Locale(identifier: "en_US_POSIX")
    format.timeZone = TimeZone(identifier: "GMT")
    format.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
    return format.date(from: httpDate).map { $0.timeIntervalSince1970 * 1000 }
  }
}

final class TrackPlayerHeadLoader: NSObject, AVAssetResourceLoaderDelegate, URLSessionDataDelegate {

  /// Sentinel scheme prefix. A wrapped URL looks like `nitrohead+https://host/path`.
  private static let schemePrefix = "nitrohead+"

  /// Serial queue the delegate methods, the session's answers and our bookkeeping run on.
  let queue = DispatchQueue(label: "com.nitroplayer.head", qos: .userInitiated)

  private let configuration: URLSessionConfiguration
  private lazy var session: URLSession = {
    let delegateQueue = OperationQueue()
    delegateQueue.maxConcurrentOperationCount = 1
    delegateQueue.underlyingQueue = queue
    return URLSession(configuration: configuration, delegate: self, delegateQueue: delegateQueue)
  }()

  // Touched only on `queue`.
  private var readsByRequest: [ObjectIdentifier: TrackHeadRead] = [:]
  private var readsByTask: [Int: TrackHeadRead] = [:]

  // What each wrapped URL streams. Written on the player and preload queues (makeAsset), read on
  // `queue`; guarded by `streamsLock`.
  private var streamsByURL: [String: (head: TrackHead, request: URLRequest)] = [:]
  private let streamsLock = NSLock()

  init(configuration: URLSessionConfiguration = .ephemeral) {
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    self.configuration = configuration
    super.init()
  }

  /// Wraps a stream's URL in the sentinel scheme so AVFoundation routes it here. Returns nil when
  /// there's no head to start from, and the stream loads as any other.
  func wrap(_ url: URL, head: TrackHead?, headers: [String: String]?) -> URL? {
    guard let head, head.exists, head.contentType != nil,
      let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
      var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
    else { return nil }
    components.scheme = Self.schemePrefix + scheme
    guard let wrappedURL = components.url else { return nil }
    var request = URLRequest(url: url)
    headers?.forEach { request.setValue($1, forHTTPHeaderField: $0) }
    streamsLock.lock()
    defer { streamsLock.unlock() }
    streamsByURL[wrappedURL.absoluteString] = (head, request)
    return wrappedURL
  }

  private func stream(for wrappedURL: URL) -> (head: TrackHead, request: URLRequest)? {
    streamsLock.lock()
    defer { streamsLock.unlock() }
    return streamsByURL[wrappedURL.absoluteString]
  }

  /// Reads a stream's bytes from one offset up to another. Must be called on `queue`.
  func read(
    head: TrackHead, request: URLRequest, from offset: Int64, to end: Int64,
    receive: @escaping (Data) -> Void, finish: @escaping (Error?) -> Void
  ) -> TrackHeadRead {
    let read = TrackHeadRead(
      head: head, request: request, from: offset, to: end, receive: receive, finish: finish)
    if read.start(in: session), let task = read.task {
      readsByTask[task.taskIdentifier] = read
    }
    return read
  }

  // MARK: - AVAssetResourceLoaderDelegate

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    shouldWaitForLoadingOfRequestedResource loadingRequest: AVAssetResourceLoadingRequest
  ) -> Bool {
    guard let wrappedURL = loadingRequest.request.url, let stream = stream(for: wrappedURL)
    else { return false }

    if let information = loadingRequest.contentInformationRequest {
      information.contentType = stream.head.contentType
      information.contentLength = stream.head.totalBytes
      information.isByteRangeAccessSupported = true
    }
    guard let dataRequest = loadingRequest.dataRequest else {
      loadingRequest.finishLoading()
      return true
    }

    let start = dataRequest.currentOffset
    let end = dataRequest.requestsAllDataToEndOfResource
      ? stream.head.totalBytes
      : dataRequest.requestedOffset + Int64(dataRequest.requestedLength)
    let key = ObjectIdentifier(loadingRequest)
    let read = read(
      head: stream.head, request: stream.request, from: start, to: end,
      receive: { dataRequest.respond(with: $0) },
      finish: { [weak self] error in
        self?.readsByRequest.removeValue(forKey: key)
        guard !loadingRequest.isCancelled, !loadingRequest.isFinished else { return }
        if let error {
          loadingRequest.finishLoading(with: error)
        } else {
          loadingRequest.finishLoading()
        }
      })
    if read.task != nil { readsByRequest[key] = read }
    return true
  }

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    didCancel loadingRequest: AVAssetResourceLoadingRequest
  ) {
    readsByRequest.removeValue(forKey: ObjectIdentifier(loadingRequest))?.cancel()
  }

  // MARK: - URLSessionDataDelegate

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let read = readsByTask[dataTask.taskIdentifier] else {
      completionHandler(.cancel)
      return
    }
    read.check(response, in: session) { [weak self] error in
      if let error {
        // Told here, as the task's own end only says it was cancelled
        self?.readsByTask.removeValue(forKey: dataTask.taskIdentifier)
        read.completed(error)
      }
      completionHandler(error == nil ? .allow : .cancel)
    }
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    readsByTask[dataTask.taskIdentifier]?.received(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    readsByTask.removeValue(forKey: task.taskIdentifier)?.completed(error)
  }
}
