//
//  TrackPlayerIndexedStream.swift
//  NitroPlayer
//
//  AVFoundation reads every fragment of YouTube's MP4 files before it plays, which takes about ten
//  seconds on a slow connection. Given an HLS playlist made from the file's own index, it fetches
//  only what it's about to play.
//

import AVFoundation
import Foundation

/// The fragments of an MP4 file, read from the `sidx` box after its header.
struct FragmentIndex {
  struct Fragment: Equatable {
    let offset: Int
    let size: Int
    let seconds: Double
  }

  let headerSize: Int
  let fragments: [Fragment]

  /// Nil when `start`, the file's first bytes, holds no whole index of media fragments.
  init?(_ start: Data) {
    let bytes = [UInt8](start)
    func number(_ at: Int, _ width: Int = 4) -> Int? {
      guard at >= 0, at + width <= bytes.count else { return nil }
      return Int(exactly: bytes[at..<(at + width)].reduce(UInt64(0)) { $0 << 8 | UInt64($1) })
    }

    var box = 0
    while let size = number(box), size >= 8, let type = number(box + 4) {
      guard type == 0x7369_6478 else {  // "sidx"
        box += size
        continue
      }
      guard box > 0, let version = number(box + 8, 1), let scale = number(box + 16), scale > 0,
        let first = version == 0 ? number(box + 24) : number(box + 28, 8),
        let count = number(box + (version == 0 ? 30 : 38), 2), count > 0
      else { return nil }
      var entry = box + (version == 0 ? 32 : 40)
      var offset = box + size + first
      var fragments: [Fragment] = []
      for _ in 0..<count {
        // The top bit marks an entry that points at another index.
        guard let length = number(entry), length > 0, length < 0x8000_0000,
          let ticks = number(entry + 4)
        else { return nil }
        fragments.append(Fragment(offset: offset, size: length, seconds: Double(ticks) / Double(scale)))
        offset += length
        entry += 12
      }
      headerSize = box
      self.fragments = fragments
      return
    }
    return nil
  }

  func playlist(for url: URL) -> String {
    let address = url.absoluteString
    let longest = fragments.map(\.seconds).max() ?? 0
    var lines = [
      "#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-TARGETDURATION:\(Int(longest.rounded(.up)))",
      "#EXT-X-PLAYLIST-TYPE:VOD", "#EXT-X-INDEPENDENT-SEGMENTS",
      "#EXT-X-MAP:URI=\"\(address)\",BYTERANGE=\"\(headerSize)@0\"",
    ]
    for fragment in fragments {
      lines.append("#EXTINF:\(String(format: "%.5f", locale: Locale(identifier: "en_US_POSIX"), fragment.seconds)),")
      lines.append("#EXT-X-BYTERANGE:\(fragment.size)@\(fragment.offset)")
      lines.append(address)
    }
    lines.append("#EXT-X-ENDLIST\n")
    return lines.joined(separator: "\n")
  }

  /// Lists the playlist `copies` times over. AVFoundation skips a fragment the server answers with
  /// an error, unless there's another copy to ask for it.
  func mainPlaylist(copies: Int) -> String {
    let seconds = fragments.reduce(0) { $0 + $1.seconds }
    let bandwidth = seconds > 0 ? Int(Double(fragments.reduce(0) { $0 + $1.size } * 8) / seconds) : 1
    let streams = (0..<copies).map { "#EXT-X-STREAM-INF:BANDWIDTH=\(max(1, bandwidth))\ncopy\($0).m3u8\n" }
    return "#EXTM3U\n#EXT-X-VERSION:7\n" + streams.joined()
  }
}

/// Hands AVFoundation the playlists for one file. A file with no index loads as it is.
final class IndexedStreamLoader: NSObject, AVAssetResourceLoaderDelegate {
  private static let address = URL(string: "nitroindexed://stream/index.m3u8")!
  /// As much as Aurral has at hand once a preview is found.
  private static let startSize = 64 * 1024
  private static let copies = 3
  private static let retryDelays: [TimeInterval] = [0.5, 1]
  private static let session = URLSession(configuration: .ephemeral)
  private static var loaderKey: UInt8 = 0

  private let url: URL
  private let headers: [String: String]
  private let queue = DispatchQueue(label: "com.nitroplayer.indexed", qos: .userInitiated)
  // Read and written on `queue`, where the delegate's methods run too.
  private var index: FragmentIndex?
  /// Where the file is, past any redirects. Set once its start has been read.
  private var fileURL: URL?
  private var reads: [ObjectIdentifier: URLSessionDataTask] = [:]

  static func asset(for url: URL, headers: [String: String]?, options: [String: Any]) -> AVURLAsset {
    let loader = IndexedStreamLoader(url: url, headers: headers ?? [:])
    let asset = AVURLAsset(url: address, options: options)
    asset.resourceLoader.setDelegate(loader, queue: loader.queue)
    // The asset doesn't keep its delegate.
    objc_setAssociatedObject(asset, &loaderKey, loader, .OBJC_ASSOCIATION_RETAIN)
    return asset
  }

  static func loads(_ item: AVPlayerItem) -> Bool {
    (item.asset as? AVURLAsset)?.url.scheme == address.scheme
  }

  private init(url: URL, headers: [String: String]) {
    self.url = url
    self.headers = headers
  }

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest
  ) -> Bool {
    readStart(for: request, retries: Self.retryDelays[...])
    return true
  }

  private func readStart(for request: AVAssetResourceLoadingRequest, retries: ArraySlice<TimeInterval>) {
    guard fileURL == nil else { return answer(request) }
    var read = URLRequest(url: url)
    headers.forEach { read.setValue($1, forHTTPHeaderField: $0) }
    read.setValue("bytes=0-\(Self.startSize - 1)", forHTTPHeaderField: "Range")
    let key = ObjectIdentifier(request)
    let task = Self.session.dataTask(with: read) { [weak self] data, response, error in
      self?.queue.async {
        guard let self else { return }
        self.reads.removeValue(forKey: key)
        guard !request.isCancelled, !request.isFinished else { return }
        guard let data, let response = response as? HTTPURLResponse,
          (200..<300).contains(response.statusCode)
        else {
          guard let delay = retries.first else {
            request.finishLoading(with: error ?? URLError(.badServerResponse))
            return
          }
          self.queue.asyncAfter(deadline: .now() + delay) {
            guard !request.isCancelled, !request.isFinished else { return }
            self.readStart(for: request, retries: retries.dropFirst())
          }
          return
        }
        self.index = FragmentIndex(data)
        self.fileURL = response.url ?? self.url
        self.answer(request)
      }
    }
    reads[key] = task
    task.resume()
  }

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader, didCancel request: AVAssetResourceLoadingRequest
  ) {
    reads.removeValue(forKey: ObjectIdentifier(request))?.cancel()
  }

  private func answer(_ request: AVAssetResourceLoadingRequest) {
    guard let fileURL else { return }
    guard let index else {
      var file = URLRequest(url: fileURL)
      headers.forEach { file.setValue($1, forHTTPHeaderField: $0) }
      request.redirect = file
      request.response = HTTPURLResponse(
        url: fileURL, statusCode: 302, httpVersion: "HTTP/1.1", headerFields: nil)
      request.finishLoading()
      return
    }
    let main = request.request.url?.lastPathComponent == Self.address.lastPathComponent
    let playlist = Data((main ? index.mainPlaylist(copies: Self.copies) : index.playlist(for: fileURL)).utf8)
    request.contentInformationRequest?.contentType = "public.m3u-playlist"
    request.contentInformationRequest?.contentLength = Int64(playlist.count)
    request.dataRequest?.respond(with: playlist)
    request.finishLoading()
  }
}
