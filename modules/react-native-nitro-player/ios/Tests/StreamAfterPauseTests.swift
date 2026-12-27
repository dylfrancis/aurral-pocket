import AVFoundation
import NitroModules
import XCTest
@testable import NitroPlayer

/// iOS can drop what a converted stream had loaded while the app is paused for long. It then asks for the stream
/// again from its start and plays that on from where the song was, so the song starts over while the clock runs on.
final class StreamAfterPauseTests: XCTestCase {
  private let core = TrackPlayerCore.shared
  private let longAgo = Date(timeIntervalSinceNow: -3600)
  private var playlistId = ""

  override func setUp() {
    super.setUp()
    playlistId = PlaylistManager.shared.createPlaylist(name: "Stream after a pause")
    onPlayerQueue { self.core.lastPathStatus = .satisfied }
  }

  override func tearDown() {
    onPlayerQueue {
      self.core.pauseInternal()
      self.core.player?.removeAllItems()
      self.core.pausedSince = nil
    }
    _ = PlaylistManager.shared.deletePlaylist(playlistId: playlistId)
    super.tearDown()
  }

  func testAStreamStartsAgainAtItsPlaceAfterALongPause() {
    onPlayerQueue {
      let before = self.load(converted: true, at: 52)
      self.core.pausedSince = self.longAgo
      self.core.playInternal()

      XCTAssertFalse(self.core.player?.currentItem === before)
      XCTAssertEqual(self.position, 52)
      XCTAssertEqual(self.requestedOffset, "52.000")
      XCTAssertNotEqual(self.core.player?.rate, 0)
    }
  }

  func testAStreamPlaysOnAfterAShortPause() {
    onPlayerQueue {
      let before = self.load(converted: true, at: 52)
      self.core.pausedSince = Date()
      self.core.playInternal()

      XCTAssertTrue(self.core.player?.currentItem === before)
    }
  }

  func testAnOriginalPlaysOnAfterALongPause() {
    onPlayerQueue {
      let before = self.load(converted: false, at: 0)
      self.core.pausedSince = self.longAgo
      self.core.playInternal()

      XCTAssertTrue(self.core.player?.currentItem === before)
    }
  }

  func testAStreamPlaysWhatItHasWhileOffline() {
    onPlayerQueue {
      let before = self.load(converted: true, at: 52)
      self.core.pausedSince = self.longAgo
      self.core.lastPathStatus = .unsatisfied
      self.core.playInternal()

      XCTAssertTrue(self.core.player?.currentItem === before)
    }
  }

  func testASeekDuringALongPauseIsWhereThePlayStarts() {
    onPlayerQueue {
      self.load(converted: true, at: 52)
      self.core.pausedSince = self.longAgo
      self.core.seekInternal(position: 100)
      let sought = self.core.player?.currentItem
      self.core.playInternal()

      XCTAssertTrue(self.core.player?.currentItem === sought, "the seek already asked for a new stream")
      XCTAssertEqual(self.position, 100)
    }
  }

  func testASeekAfterALongPauseDoesNotTrustWhatHadLoaded() throws {
    let before = try loadReadyStream(at: 0)
    onPlayerQueue {
      self.core.pausedSince = Date()
      self.core.seekInternal(position: 2)
      XCTAssertTrue(self.core.player?.currentItem === before)

      self.core.pausedSince = self.longAgo
      self.core.seekInternal(position: 5)
      XCTAssertFalse(self.core.player?.currentItem === before)
      XCTAssertEqual(self.position, 5)
    }
  }

  func testAStalledStreamStartsAgainAtItsPlaceOnceTheNetworkIsBack() throws {
    let before = try loadReadyStream(at: 3)
    onPlayerQueue {
      self.core.intendedToPlay = true
      self.core.isInterrupted = false
      self.core.handleNetworkRestored()

      XCTAssertFalse(self.core.player?.currentItem === before)
      XCTAssertEqual(self.position, 3)
    }
  }

  func testAnotherSongStartsItsOwnPause() {
    onPlayerQueue {
      self.core.pausedSince = self.longAgo
      self.load(converted: true, at: 0)
      // Called here, as the player's own report comes later, after changes that reset the clock as well
      self.core.currentItemDidChange()

      XCTAssertNotEqual(self.core.pausedSince, self.longAgo)
    }
  }

  func testAStreamStartsAgainAtItsPlaceAfterALongInterruption() {
    var before: AVPlayerItem?
    onPlayerQueue { before = self.load(converted: true, at: 52) }
    onPlayerQueue {
      self.core.pausedSince = self.longAgo
      self.core.intendedToPlay = true
      self.core.isInterrupted = true
      // Queued behind this block, so nothing else gets in between
      self.core.handleAudioSessionInterruption(
        Notification(
          name: AVAudioSession.interruptionNotification,
          userInfo: [
            AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.ended.rawValue,
            AVAudioSessionInterruptionOptionKey: AVAudioSession.InterruptionOptions.shouldResume.rawValue,
          ]))
    }
    onPlayerQueue {
      XCTAssertFalse(self.core.player?.currentItem === before)
      XCTAssertEqual(self.position, 52)
    }
  }

  func testAPauseIsTimedUntilPlaybackGoesOn() throws {
    _ = try loadReadyStream(at: 0)
    waitUntilPausedOnItem()
    onPlayerQueue {
      self.core.pausedSince = self.longAgo
      self.core.player?.rate = 1
    }
    waitUntil("playing clears it") { self.core.pausedSince == nil }
    onPlayerQueue { self.core.pauseInternal() }
    waitUntil("pausing sets it") { self.core.pausedSince != nil }
  }

  // MARK: - Helpers

  private var position: Double? { core.player?.currentItem?.trackTimeSeconds }

  private var requestedOffset: String? {
    guard let asset = core.player?.currentItem?.asset as? AVURLAsset else { return nil }
    return URLComponents(url: asset.url, resolvingAgainstBaseURL: false)?
      .queryItems?.first { $0.name == "timeOffset" }?.value
  }

  private func onPlayerQueue(_ block: @escaping () -> Void) {
    core.playerQueue.sync(execute: block)
  }

  /// Until the engine has handled the item change, which resets the clock as well.
  private func waitUntilPausedOnItem() {
    waitUntil("the player settles") {
      guard let player = self.core.player, let item = player.currentItem else { return false }
      return self.core.lastHandledItem === item && player.timeControlStatus == .paused
    }
  }

  private func waitUntil(_ what: String, _ condition: @escaping () -> Bool) {
    let met = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.core.playerQueue.sync(execute: condition) }, object: nil)
    met.expectationDescription = what
    wait(for: [met], timeout: 10)
  }

  /// A converted stream whose audio has loaded: ten silent seconds from a file.
  private func loadReadyStream(at position: Double) throws -> AVPlayerItem? {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).wav")
    addTeardownBlock { try? FileManager.default.removeItem(at: file) }
    try silentWav(seconds: 10).write(to: file)

    var item: AVPlayerItem?
    onPlayerQueue { item = self.load(converted: true, at: position, from: file.absoluteString) }
    waitUntil("the stream is ready") { item?.status == .readyToPlay && item?.loadedTimeRanges.isEmpty == false }
    return item
  }

  /// Written by hand, as `AVAudioFile` can leave the file unfinished when the player opens it. 8 kHz, 16 bit, mono.
  private func silentWav(seconds: Int) -> Data {
    let rate = 8000
    let size = rate * 2 * seconds
    func bytes(_ value: Int, _ count: Int) -> [UInt8] { (0..<count).map { UInt8(truncatingIfNeeded: value >> ($0 * 8)) } }

    var wav = Data("RIFF".utf8) + bytes(36 + size, 4) + Data("WAVEfmt ".utf8) + bytes(16, 4)
    wav += bytes(1, 2) + bytes(1, 2) + bytes(rate, 4) + bytes(rate * 2, 4) + bytes(2, 2) + bytes(16, 2)
    wav += Data("data".utf8) + bytes(size, 4)
    return wav + Data(count: size)
  }

  /// Puts a paused song on the player, `position` seconds in. Nothing answers at its usual address.
  @discardableResult
  private func load(
    converted: Bool, at position: Double, from url: String = "http://127.0.0.1:9/song?format=aac"
  ) -> AVPlayerItem? {
    let track = TrackItem(
      id: "song", title: "Song", artist: "", album: "", duration: 240,
      url: url, artwork: nil,
      extraPayload: AnyMap.fromJSON(["pocketSeeksByTimeOffset": converted]))
    // The engine finds it there. A test can't see `currentTracks`: Swift hides lists of C++ types from other modules.
    _ = PlaylistManager.shared.addTrackToPlaylist(playlistId: playlistId, track: track)
    core.intendedToPlay = false
    let item = converted ? core.makeStreamItem(for: track, startingAt: position) : core.createGaplessPlayerItem(for: track)
    guard let item else {
      XCTFail("no item")
      return nil
    }
    core.player?.removeAllItems()
    core.player?.insert(item, after: nil)
    return item
  }
}
