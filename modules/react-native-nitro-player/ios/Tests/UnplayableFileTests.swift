import AVFoundation
import NitroModules
import XCTest
@testable import NitroPlayer

/// iOS opens a file by its extension, and won't open a WAV named .m4a. An AVQueuePlayer then steps over it, so the app
/// has to hear of it to play the song from its stream.
final class UnplayableFileTests: XCTestCase {
  private let core = TrackPlayerCore.shared
  private let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  private var playlistId = ""
  private var listeners: [() -> Void] = []

  override func setUpWithError() throws {
    try super.setUpWithError()
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    playlistId = PlaylistManager.shared.createPlaylist(name: "Unplayable file")
    try addSong("first", file: "first.wav")
    try addSong("misnamed", file: "misnamed.m4a")
    try addSong("last", file: "last.wav")
  }

  override func tearDown() {
    listeners.forEach { $0() }
    onPlayerQueue {
      self.core.pauseInternal()
      self.core.player?.removeAllItems()
      self.core.lastPathStatus = .satisfied
    }
    _ = PlaylistManager.shared.deletePlaylist(playlistId: playlistId)
    try? FileManager.default.removeItem(at: folder)
    super.tearDown()
  }

  /// Read from the engine's log: Swift hides the listener, which takes a list of C++ types, from other modules.
  func testTheAppIsAskedAboutAFileThatFailsInTheQueueBeforeItsTurn() {
    let before = timesAsked("misnamed")
    play("first")

    let asked = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.timesAsked("misnamed") > before }, object: nil)
    wait(for: [asked], timeout: 10)
    XCTAssertEqual(currentSong, "first")
    XCTAssertEqual(timesAsked("last"), 0)
  }

  func testAFileThatFailsAtItsTurnIsLeftToTheAppAlsoOffline() {
    let failed = expectation(description: "stopped on an error")
    failed.assertForOverFulfill = false
    let id = core.addOnPlaybackStateChangeListener { state, reason in
      if state == .stopped, reason == .error { failed.fulfill() }
    }
    listeners.append { [core] in core.removeOnPlaybackStateChangeListener(id: id) }

    onPlayerQueue { self.core.lastPathStatus = .unsatisfied }
    play("misnamed")

    wait(for: [failed], timeout: 10)
    // iOS steps over a failed item within 50 ms
    let movedOn = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.currentSong != "misnamed" }, object: nil)
    movedOn.isInverted = true
    wait(for: [movedOn], timeout: 1)
  }

  func testPlayMovesOnFromAFileWhenTheNextSongFailsInTheQueue() throws {
    // Nothing answers at the song's address
    addTrack("unreachable", url: "http://127.0.0.1:9/song")
    try addSong("after", file: "after.wav")
    play("last")
    waitUntil("the next song failed") { self.core.player?.items().dropFirst().first?.status == .failed }
    onPlayerQueue { self.core.seekInternal(position: 59) }

    waitUntil("the song after it plays") {
      let current = self.core.player?.currentItem
      return current?.trackId == "after" && (current?.currentTime().seconds ?? 0) > 0
    }
  }

  // MARK: - Helpers

  private func waitUntil(_ what: String, _ condition: @escaping () -> Bool) {
    let met = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.core.playerQueue.sync(execute: condition) }, object: nil)
    met.expectationDescription = what
    wait(for: [met], timeout: 10)
  }

  private var currentSong: String? {
    core.playerQueue.sync { core.player?.currentItem?.trackId }
  }

  private func timesAsked(_ song: String) -> Int {
    let log = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("player-engine.log")
    let text = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
    return text.components(separatedBy: "queued file failed track=\(song),").count - 1
  }

  private func onPlayerQueue(_ block: @escaping () -> Void) {
    core.playerQueue.sync(execute: block)
  }

  private func play(_ song: String) {
    onPlayerQueue {
      self.core.playSongInternal(songId: song, fromPlaylist: self.playlistId)
      self.core.playInternal()
    }
  }

  /// A minute of silence under `file`'s name.
  private func addSong(_ id: String, file: String) throws {
    let wav = folder.appendingPathComponent("\(id)-source.wav")
    let format = AVAudioFormat(standardFormatWithSampleRate: 8000, channels: 1)!
    let silence = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8000 * 60)!
    silence.frameLength = silence.frameCapacity
    try AVAudioFile(forWriting: wav, settings: format.settings).write(from: silence)
    let url = folder.appendingPathComponent(file)
    try FileManager.default.moveItem(at: wav, to: url)
    addTrack(id, url: url.path)
  }

  private func addTrack(_ id: String, url: String) {
    let track = TrackItem(
      id: id, title: id, artist: "", album: "", duration: 60, url: url, artwork: nil,
      extraPayload: AnyMap.fromJSON(["pocketFailsToApp": url.hasPrefix("/")]))
    _ = PlaylistManager.shared.addTrackToPlaylist(playlistId: playlistId, track: track)
  }
}
