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
}
