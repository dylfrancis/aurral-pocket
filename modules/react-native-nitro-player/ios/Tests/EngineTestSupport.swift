import AVFoundation
import NitroModules
import Network
import XCTest
@testable import NitroPlayer

/// A playlist of silent songs on the real engine, played by the real AVQueuePlayer.
final class TestQueue {
  let core = TrackPlayerCore.shared
  private let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  private let playlistId = PlaylistManager.shared.createPlaylist(name: "Test queue")
  private var songs: [String] = []

  init() throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  }

  /// Adds a minute of silence that plays from `file`, whose extension can be wrong.
  func addFile(_ id: String, file: String) throws {
    let url = folder.appendingPathComponent(file)
    try silence(in: "wav", [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 8000, AVNumberOfChannelsKey: 1])
      .write(to: url)
    add(id, url: url.path, failsToApp: true)
  }

  func addStream(_ id: String, url: URL) {
    add(id, url: url.absoluteString, failsToApp: false)
  }

  /// A minute as Aurral streams it. Behind the engine's redirect resolver, iOS won't open a WAV.
  func streamedSilence() throws -> Data {
    try silence(
      in: "m4a", [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1])
  }

  private func silence(in type: String, _ settings: [String: Any]) throws -> Data {
    let url = folder.appendingPathComponent("\(UUID().uuidString).\(type)")
    // The file is only whole once it's let go
    try autoreleasepool {
      let file = try AVAudioFile(forWriting: url, settings: settings)
      let minute = AVAudioFrameCount(file.processingFormat.sampleRate * 60)
      let silence = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: minute)!
      silence.frameLength = minute
      try file.write(from: silence)
    }
    return try Data(contentsOf: url)
  }

  func play(_ song: String) {
    onPlayerQueue {
      self.core.playSongInternal(songId: song, fromPlaylist: self.playlistId)
      self.core.playInternal()
    }
  }

  func onPlayerQueue(_ block: @escaping () -> Void) {
    core.playerQueue.sync(execute: block)
  }

  /// The song the player is on.
  var current: String? {
    core.playerQueue.sync { core.player?.currentItem?.trackId }
  }

  /// The song whose audio is running.
  var heard: String? {
    core.playerQueue.sync {
      guard let item = core.player?.currentItem, item.currentTime().seconds > 0 else { return nil }
      return item.trackId
    }
  }

  var nextSongFailed: Bool {
    core.playerQueue.sync { core.player?.items().dropFirst().first?.status == .failed }
  }

  /// Leaves nothing for the next test. The engine puts a song of its own queue in the place of an item it doesn't know.
  func remove() {
    for song in songs { _ = PlaylistManager.shared.removeTrackFromPlaylist(playlistId: playlistId, trackId: song) }
    onPlayerQueue {
      self.core.pauseInternal()
      self.core.player?.removeAllItems()
      self.core.syncCurrentPlaylistOnQueue(playlistId: self.playlistId)
      self.core.lastPathStatus = .satisfied
      self.core.failedItemRetryCounts.removeAll()
      self.core.failedSongsInARow = 0
    }
    _ = PlaylistManager.shared.deletePlaylist(playlistId: playlistId)
    try? FileManager.default.removeItem(at: folder)
  }

  private func add(_ id: String, url: String, failsToApp: Bool) {
    let track = TrackItem(
      id: id, title: id, artist: "", album: "", duration: 60, url: url, artwork: nil,
      extraPayload: AnyMap.fromJSON(["pocketFailsToApp": failsToApp]))
    _ = PlaylistManager.shared.addTrackToPlaylist(playlistId: playlistId, track: track)
    songs.append(id)
  }
}

extension XCTestCase {
  func waitUntil(_ what: String, timeout: TimeInterval = 15, _ condition: @escaping () -> Bool) {
    let met = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in condition() }, object: nil)
    met.expectationDescription = what
    wait(for: [met], timeout: timeout)
  }
}

/// Serves one file at every path, or answers with `status` instead while one is set.
final class TestServer {
  private let listener: NWListener
  private let body: Data
  private let queue = DispatchQueue(label: "test server")
  private var status: String?

  init(body: Data) throws {
    self.body = body
    listener = try NWListener(using: .tcp, on: .any)
    let ready = DispatchSemaphore(value: 0)
    listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
    listener.newConnectionHandler = { [weak self] connection in
      guard let self else { return }
      connection.start(queue: self.queue)
      self.answer(connection, received: Data())
    }
    listener.start(queue: queue)
    guard ready.wait(timeout: .now() + 5) == .success else { throw URLError(.cannotConnectToHost) }
  }

  func url(_ song: String) -> URL { URL(string: "http://127.0.0.1:\(listener.port!.rawValue)/\(song)")! }

  func fail(with status: String?) { queue.sync { self.status = status } }

  func stop() { listener.cancel() }

  private func answer(_ connection: NWConnection, received: Data) {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
      guard let self, let data, error == nil else { return connection.cancel() }
      let request = received + data
      guard let end = request.range(of: Data("\r\n\r\n".utf8)) else { return self.answer(connection, received: request) }
      let head = String(decoding: request[..<end.lowerBound], as: UTF8.self)
      connection.send(
        content: self.response(to: head), completion: .contentProcessed { _ in self.answer(connection, received: Data()) })
    }
  }

  private func response(to head: String) -> Data {
    if let status { return Data("HTTP/1.1 \(status)\r\nContent-Length: 0\r\n\r\n".utf8) }
    var range = 0..<body.count
    var lines = ["HTTP/1.1 200 OK"]
    if let match = head.range(of: #"(?<=[Rr]ange: bytes=)\d+-\d*"#, options: .regularExpression) {
      let bounds = head[match].split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
      range = bounds[0]!..<min((bounds[1] ?? body.count - 1) + 1, body.count)
      lines = ["HTTP/1.1 206 Partial Content", "Content-Range: bytes \(range.lowerBound)-\(range.upperBound - 1)/\(body.count)"]
    }
    lines += ["Content-Type: audio/mp4", "Accept-Ranges: bytes", "Content-Length: \(range.count)", "", ""]
    return Data(lines.joined(separator: "\r\n").utf8) + (head.hasPrefix("HEAD") ? Data() : body[range])
  }
}
