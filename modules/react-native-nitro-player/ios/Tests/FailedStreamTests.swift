import AVFoundation
import XCTest
@testable import NitroPlayer

/// Songs the server fails to send, for a while or for good.
final class FailedStreamTests: XCTestCase {
  private var queue: TestQueue!
  private var server: TestServer!
  private var core: TrackPlayerCore { queue.core }

  override func setUpWithError() throws {
    try super.setUpWithError()
    queue = try TestQueue()
    server = try TestServer(body: queue.streamedSilence())
  }

  override func tearDown() {
    queue.remove()
    server.stop()
    super.tearDown()
  }

  func testNextPlaysASongThatFailedInTheQueueOnceTheServerIsBack() throws {
    try queue.addFile("first", file: "first.wav")
    queue.addStream("stream", url: server.url("stream"))
    try queue.addFile("last", file: "last.wav")
    server.fail(with: "502 Bad Gateway")
    queue.play("first")
    waitUntil("the next song failed") { self.queue.nextSongFailed }

    server.fail(with: nil)
    queue.onPlayerQueue { self.core.skipToNextInternal() }

    // iOS would play the last song under this one's name
    waitUntil("the song plays") { self.queue.heard == "stream" }
  }

  func testTheEndOfASongPlaysTheNextOneThatFailedInTheQueue() throws {
    try queue.addFile("first", file: "first.wav")
    queue.addStream("stream", url: server.url("stream"))
    try queue.addFile("last", file: "last.wav")
    server.fail(with: "502 Bad Gateway")
    queue.play("first")
    waitUntil("the next song failed") { self.queue.nextSongFailed }

    server.fail(with: nil)
    queue.onPlayerQueue { self.core.seekInternal(position: 59) }

    waitUntil("the song plays") { self.queue.heard == "stream" }
  }

  func testASongWaitsForTheServer() throws {
    queue.addStream("stream", url: server.url("stream"))
    try queue.addFile("last", file: "last.wav")
    server.fail(with: "502 Bad Gateway")
    queue.play("stream")
    waitUntil("the song failed") { self.core.playerQueue.sync { self.core.failedItemRetryCounts["stream"] != nil } }
    XCTAssertEqual(queue.current, "stream")

    server.fail(with: nil)
    waitUntil("the song plays") { self.queue.heard == "stream" }
  }

  func testASongTheServerDoesNotHaveIsPassedOver() throws {
    queue.addStream("gone", url: server.url("gone"))
    try queue.addFile("last", file: "last.wav")
    server.fail(with: "404 Not Found")
    queue.play("gone")

    waitUntil("the last song plays", timeout: 5) { self.queue.heard == "last" }
  }

  func testSeveralFailedSongsInARowStopTheQueue() throws {
    for song in ["one", "two", "three", "four"] { queue.addStream(song, url: server.url(song)) }
    server.fail(with: "404 Not Found")
    queue.play("one")

    waitUntil("the queue stops") { self.core.playerQueue.sync { !self.core.intendedToPlay } }
    XCTAssertEqual(queue.current, "three")
  }

  func testPlayTriesAFailedSongAgain() throws {
    queue.addStream("stream", url: server.url("stream"))
    server.fail(with: "404 Not Found")
    queue.play("stream")
    waitUntil("the engine gave up") { self.core.playerQueue.sync { !self.core.intendedToPlay } }

    server.fail(with: nil)
    queue.onPlayerQueue { self.core.playInternal() }

    waitUntil("the song plays") { self.queue.heard == "stream" }
  }

  /// The player drops a queue's last song when it fails, and the app's answer puts it back. With its retries refilled
  /// each time, it asked the server for the song without end.
  func testASongPutBackAfterItFailedKeepsItsRetryCount() {
    queue.onPlayerQueue {
      self.put("last")
      self.core.failedItemRetryCounts = ["last": 2]
      self.core.player?.removeAllItems()
      self.core.currentItemDidChange()
      self.put("last")
      XCTAssertEqual(self.core.failedItemRetryCounts["last"], 2)

      self.put("other")
      XCTAssertNil(self.core.failedItemRetryCounts["last"], "another song has fresh retries")
    }
  }

  /// The engine tells the app of a change when its index moves. Rebuilt in between, as by the app's answer about a song,
  /// the queue moved it first, and the app went on showing the song before.
  func testAQueueRebuiltDuringAChangeLeavesTheIndexToIt() throws {
    try queue.addFile("first", file: "first.wav")
    try queue.addFile("second", file: "second.wav")
    queue.play("first")
    waitUntil("the first song plays") { self.queue.heard == "first" }

    queue.onPlayerQueue {
      self.core.player?.advanceToNextItem()
      self.core.rebuildAVQueueFromCurrentPosition()
      XCTAssertEqual(self.core.currentTrackIndex, 0)
    }

    waitUntil("the change is handled") { self.core.playerQueue.sync { self.core.currentTrackIndex == 1 } }
  }

  // MARK: - Helpers

  /// Nothing answers at the song's address.
  private func put(_ song: String) {
    let item = AVPlayerItem(url: URL(string: "http://127.0.0.1:9/\(song)")!)
    item.trackId = song
    core.player?.removeAllItems()
    core.player?.insert(item, after: nil)
    core.currentItemDidChange()
  }
}
