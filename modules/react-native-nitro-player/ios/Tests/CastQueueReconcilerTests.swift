import XCTest
@testable import NitroPlayer

/// The speaker drops an insert sent while a removal is still on its way, so the reconciler sends one queue change
/// at a time and plans the next from the newest queue the app wants, once the speaker has reported the last one.
final class CastQueueReconcilerTests: XCTestCase {
  /// A reconciler that has learned the speaker's queue: items 1, 2 and 3 play songs a, b and c.
  private func reconcilerHolding(_ songs: [CastItemID: String]) -> CastQueueReconciler {
    let reconciler = CastQueueReconciler()
    reconciler.beginAdoption()
    _ = reconciler.queueObserved(songs.keys.sorted())
    for (item, song) in songs { _ = reconciler.verified(item, trackId: song) }
    return reconciler
  }

  func testANewerQueueWaitsForTheSpeakersReportAndWins() {
    let reconciler = reconcilerHolding([1: "a", 2: "b", 3: "c"])

    guard case .send(.remove(["b"])) = reconciler.desired(ids: ["a", "c"], currentId: "a") else {
      return XCTFail("the first change goes out at once")
    }
    guard case .none = reconciler.desired(ids: ["a"], currentId: "a") else {
      return XCTFail("a second change waits while the first is on its way")
    }
    reconciler.requestAssigned(7)
    guard case .none = reconciler.requestCompleted(7) else {
      return XCTFail("the request's answer alone isn't the speaker's queue")
    }
    guard case .send(.remove(["c"])) = reconciler.queueObserved([1, 3]) else {
      return XCTFail("once the speaker reports, the newest queue is planned")
    }
  }

  /// Just after a resume the speaker's queue reads as empty. Planned against that, an edit reloads the queue, which
  /// restarts the song.
  func testAnEditAfterAResumeWaitsUntilTheSpeakersQueueIsKnownAgain() {
    let reconciler = reconcilerHolding([1: "a", 2: "b", 3: "c"])
    reconciler.sessionSuspended()
    _ = reconciler.sessionResumed()

    guard case .none = reconciler.queueObserved([]),
      case .none = reconciler.desired(ids: ["a", "c"], currentId: "a")
    else {
      return XCTFail("nothing is sent while the speaker's queue is unknown")
    }
    guard case .send(.remove(["b"])) = reconciler.queueObserved([1, 2, 3]) else {
      return XCTFail("the edit goes out, without a reload, once it's known")
    }
  }

  /// Loads wait by the same rule, but the test target can't make one: its tracks are C++ types.
  func testAnUnloadAskedForWhileSuspendedGoesOutOnceOnResume() {
    let reconciler = reconcilerHolding([1: "a", 2: "b"])
    reconciler.sessionSuspended()

    guard case .none = reconciler.unloadRequested() else {
      return XCTFail("nothing reaches the speaker while the session is suspended")
    }
    guard case .sendUnload = reconciler.sessionResumed() else {
      return XCTFail("it goes out when the session resumes")
    }
    reconciler.sessionSuspended()
    guard case .none = reconciler.sessionResumed() else {
      return XCTFail("a later resume doesn't send it again")
    }
  }
}
