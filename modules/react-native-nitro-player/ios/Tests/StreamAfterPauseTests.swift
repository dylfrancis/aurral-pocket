import AVFoundation
import NitroModules
import XCTest
@testable import NitroPlayer

/// iOS can drop what a converted stream had loaded while the app is paused for long. It then asks for the stream
/// again from its start and plays that on from where the song was, so the song starts over while the clock runs on.
final class StreamAfterPauseTests: XCTestCase {
  private let core = TrackPlayerCore.shared
  private let longAgo = Date(timeIntervalSinceNow: -3600)
  private let silentServer = SilentServer()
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

  func testASeekAfterALongPauseDoesNotTrustWhatHadLoaded() {
    onPlayerQueue {
      let before = self.loadReadyStream(at: 0)
      self.core.pausedSince = Date()
      self.core.seekInternal(position: 2)
      XCTAssertTrue(self.core.player?.currentItem === before)

      self.core.pausedSince = self.longAgo
      self.core.seekInternal(position: 5)
      XCTAssertFalse(self.core.player?.currentItem === before)
      XCTAssertEqual(self.position, 5)
    }
  }

  func testAStalledStreamStartsAgainAtItsPlaceOnceTheNetworkIsBack() {
    onPlayerQueue {
      let before = self.loadReadyStream(at: 3)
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

  func testAPauseIsTimedUntilPlaybackGoesOn() {
    onPlayerQueue {
      self.loadReadyStream(at: 0)
      // Handled here, as the item change resets the clock as well
      self.core.currentItemDidChange()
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

  private func waitUntil(_ what: String, _ condition: @escaping () -> Bool) {
    let met = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in self.core.playerQueue.sync(execute: condition) }, object: nil)
    met.expectationDescription = what
    wait(for: [met], timeout: 10)
  }

  /// Puts a paused converted stream on the player that says it has loaded, `position` seconds in.
  @discardableResult
  private func loadReadyStream(at position: Double) -> AVPlayerItem {
    let track = addTrack(converted: true)
    let asset = AVURLAsset(url: URL(string: "silent-server://song")!)
    asset.resourceLoader.setDelegate(silentServer, queue: .global())
    let item = LoadedItem(asset: asset)
    item.trackId = track.id
    item.streamOffset = position
    put(item)
    return item
  }

  /// Puts a paused song on the player, `position` seconds in.
  @discardableResult
  private func load(converted: Bool, at position: Double) -> AVPlayerItem? {
    let track = addTrack(converted: converted)
    let item = converted ? core.makeStreamItem(for: track, startingAt: position) : core.createGaplessPlayerItem(for: track)
    guard let item else {
      XCTFail("no item")
      return nil
    }
    put(item)
    return item
  }

  /// The engine finds the song in its playlist. A test can't see `currentTracks`: Swift hides lists of C++ types
  /// from other modules. Nothing answers at the song's address.
  private func addTrack(converted: Bool) -> TrackItem {
    let track = TrackItem(
      id: "song", title: "Song", artist: "", album: "", duration: 240,
      url: "http://127.0.0.1:9/song?format=aac", artwork: nil,
      extraPayload: AnyMap.fromJSON(["pocketSeeksByTimeOffset": converted]))
    _ = PlaylistManager.shared.addTrackToPlaylist(playlistId: playlistId, track: track)
    return track
  }

  private func put(_ item: AVPlayerItem) {
    core.intendedToPlay = false
    core.player?.removeAllItems()
    core.player?.insert(item, after: nil)
  }
}

/// Says it has loaded ten seconds, as a stream does whose data iOS has dropped. No audio needs to load for it.
private final class LoadedItem: AVPlayerItem {
  override var status: AVPlayerItem.Status { .readyToPlay }
  override var loadedTimeRanges: [NSValue] {
    [NSValue(timeRange: CMTimeRange(start: .zero, duration: CMTime(seconds: 10, preferredTimescale: 600)))]
  }
}

/// Never answers, so an item neither plays nor fails.
private final class SilentServer: NSObject, AVAssetResourceLoaderDelegate {
  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader, shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest
  ) -> Bool { true }
}
