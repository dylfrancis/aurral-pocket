import AVFoundation
import XCTest
@testable import NitroPlayer

/// A stream the server fails to send.
final class FailedStreamTests: XCTestCase {
  private let core = TrackPlayerCore.shared

  override func tearDown() {
    onPlayerQueue {
      self.core.player?.removeAllItems()
      self.core.failedItemRetryCounts.removeAll()
    }
    super.tearDown()
  }

  /// The player drops a queue's last song when it fails, and the app's answer puts it back. With its retries refilled
  /// each time, it asked the server for the song without end.
  func testASongPutBackAfterItFailedKeepsItsRetryCount() {
    onPlayerQueue {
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

  // MARK: - Helpers

  private func onPlayerQueue(_ block: @escaping () -> Void) {
    core.playerQueue.sync(execute: block)
  }

  /// Nothing answers at the song's address.
  private func put(_ song: String) {
    let item = AVPlayerItem(url: URL(string: "http://127.0.0.1:9/\(song)")!)
    item.trackId = song
    core.player?.removeAllItems()
    core.player?.insert(item, after: nil)
    core.currentItemDidChange()
  }
}
