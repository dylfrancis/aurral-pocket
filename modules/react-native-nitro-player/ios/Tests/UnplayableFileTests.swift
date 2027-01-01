import AVFoundation
import XCTest
@testable import NitroPlayer

/// iOS opens a file by its extension, and won't open a WAV named .m4a. An AVQueuePlayer then steps over it, so the app
/// has to hear of it to play the song from its stream.
final class UnplayableFileTests: XCTestCase {
  private var queue: TestQueue!
  private var core: TrackPlayerCore { queue.core }

  override func setUpWithError() throws {
    try super.setUpWithError()
    queue = try TestQueue()
    try queue.addFile("first", file: "first.wav")
    try queue.addFile("misnamed", file: "misnamed.m4a")
    try queue.addFile("last", file: "last.wav")
  }

  override func tearDown() {
    queue.remove()
    super.tearDown()
  }

  /// Read from the engine's log: Swift hides the listener, which takes a list of C++ types, from other modules.
  func testTheAppIsAskedAboutAFileThatFailsInTheQueueBeforeItsTurn() {
    let before = timesAsked("misnamed")
    queue.play("first")

    waitUntil("the app is asked") { self.timesAsked("misnamed") > before }
    XCTAssertEqual(queue.current, "first")
    XCTAssertEqual(timesAsked("last"), 0)
  }

  func testAFileThatFailsAtItsTurnIsLeftToTheAppAlsoOffline() {
    let failed = expectation(description: "stopped on an error")
    failed.assertForOverFulfill = false
    let id = core.addOnPlaybackStateChangeListener { state, reason in
      if state == .stopped, reason == .error { failed.fulfill() }
    }
    defer { core.removeOnPlaybackStateChangeListener(id: id) }

    queue.onPlayerQueue { self.core.lastPathStatus = .unsatisfied }
    queue.play("misnamed")

    wait(for: [failed], timeout: 10)
    // iOS steps over a failed item within 50 ms
    let movedOn = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.queue.current != "misnamed" }, object: nil)
    movedOn.isInverted = true
    wait(for: [movedOn], timeout: 1)
  }

  func testPlayMovesOnFromAFileWhenTheNextSongFailsInTheQueue() throws {
    // Nothing answers at the song's address
    queue.addStream("unreachable", url: URL(string: "http://127.0.0.1:9/song")!)
    try queue.addFile("after", file: "after.wav")
    queue.play("last")
    waitUntil("the next song failed") { self.queue.nextSongFailed }
    queue.onPlayerQueue { self.core.seekInternal(position: 59) }

    waitUntil("the song after it plays") { self.queue.heard == "after" }
  }

  // MARK: - Helpers

  private func timesAsked(_ song: String) -> Int {
    let log = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("player-engine.log")
    let text = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
    return text.components(separatedBy: "queued file failed track=\(song),").count - 1
  }
}
