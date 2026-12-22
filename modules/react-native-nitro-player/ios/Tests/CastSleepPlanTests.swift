import XCTest
@testable import NitroPlayer

/// iOS suspends the app while casting, so the speaker is told ahead of time where to pause for a sleep timer.
final class CastSleepPlanTests: XCTestCase {
  private let now = Date(timeIntervalSince1970: 1_000_000)

  /// Items 1, 2, 3… play songs a, b, c… of 200 seconds each. The first one plays, 50 seconds in.
  private func plan(
    _ stop: SleepStop?, songs: Int = 4, current: CastItemID = 1, repeatMode: RepeatMode = .off, looksAhead: Bool = false
  ) -> CastSleepPlan {
    let queue = (1...songs).map {
      CastSleepPlan.Item(id: CastItemID($0), trackId: String("abcdefgh".dropFirst($0 - 1).prefix(1)), duration: 200)
    }
    return .make(
      stop: stop, queue: queue, currentId: current, position: 50, repeatMode: repeatMode, looksAhead: looksAhead, now: now)
  }

  func testTheSpeakerPausesOnTheSongAfterTheOneItStopsAfter() {
    let afterThisSong = plan(.currentTrackEnd)
    XCTAssertEqual(afterThisSong.mark, CastSleepMark(item: 2, before: [1], reachedAt: now.addingTimeInterval(150)))
    XCTAssertFalse(afterThisSong.needsRepeatOff)

    let afterTheThird = plan(.trackEnd("c"))
    XCTAssertEqual(afterTheThird.mark, CastSleepMark(item: 4, before: [1, 2, 3], reachedAt: now.addingTimeInterval(550)))
  }

  func testATimeFallsAtTheEndOfTheSongPlayingBy() {
    let inFiveMinutes = SleepStop.at(now.addingTimeInterval(300))
    XCTAssertEqual(plan(inFiveMinutes), CastSleepPlan(), "with the app running, the timer pauses the speaker itself")
    XCTAssertEqual(plan(inFiveMinutes, looksAhead: true).mark?.item, 3, "song b plays from 2:30 to 5:50")
    XCTAssertEqual(plan(.at(now.addingTimeInterval(60)), looksAhead: true).mark?.item, 2)
  }

  func testAQueueThatEndsFirstNeedsNoMark() {
    XCTAssertEqual(plan(.at(now.addingTimeInterval(3600)), looksAhead: true), CastSleepPlan())
    XCTAssertEqual(plan(.currentTrackEnd, current: 4), CastSleepPlan())
    XCTAssertEqual(plan(.trackEnd("gone")), CastSleepPlan())
  }

  func testRepeatOneIsHeldOffForTheSongToEnd() {
    let repeated = plan(.currentTrackEnd, repeatMode: .track)
    XCTAssertEqual(repeated.mark?.item, 2)
    XCTAssertTrue(repeated.needsRepeatOff, "the speaker would start the song over, never reaching the next one")
    XCTAssertEqual(plan(.currentTrackEnd, songs: 1, repeatMode: .track), CastSleepPlan(needsRepeatOff: true))
  }

  func testARepeatedQueueStopsOnItsFirstSong() {
    XCTAssertEqual(plan(.currentTrackEnd, current: 4, repeatMode: .playlist).mark?.item, 1)
  }

  /// Nothing can stop the speaker later on, so it stops early rather than play all night.
  func testATimePastAWholeRepeatedQueueStopsEarly() {
    let inAnHour = SleepStop.at(now.addingTimeInterval(3600))
    XCTAssertEqual(plan(inAnHour, repeatMode: .playlist, looksAhead: true), CastSleepPlan(needsRepeatOff: true))
    XCTAssertEqual(plan(inAnHour, current: 3, repeatMode: .playlist, looksAhead: true).mark?.item, 2)
  }

  func testNoTimerNeedsNothing() {
    XCTAssertEqual(plan(nil, repeatMode: .playlist, looksAhead: true), CastSleepPlan())
  }
}
