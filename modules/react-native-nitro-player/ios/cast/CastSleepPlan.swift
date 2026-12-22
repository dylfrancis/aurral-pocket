// iOS suspends the app while casting, so the receiver is told ahead where to stop for a sleep timer: it pauses on
// reaching a queue item that doesn't autoplay. Pure: no Cast SDK types.

import Foundation

struct CastSleepMark: Equatable {
  /// The item the receiver pauses on reaching.
  let item: CastItemID
  /// The items that play until then. On any other one, the receiver has got to the mark or past it.
  let before: Set<CastItemID>
  /// When the receiver gets there, if nothing changes.
  let reachedAt: Date
}

struct CastSleepPlan: Equatable {
  struct Item {
    let id: CastItemID
    let trackId: String
    let duration: Double
  }

  var mark: CastSleepMark?
  /// The receiver would start the song or the queue over instead of stopping.
  var needsRepeatOff = false

  /// A timed stop is only marked with `looksAhead`, for when the app is about to be suspended. One past where the song
  /// or queue would start over stops there instead, as nothing could stop the receiver later on.
  static func make(
    stop: SleepStop?, queue: [Item], currentId: CastItemID, position: Double, repeatMode: RepeatMode,
    looksAhead: Bool, now: Date
  ) -> CastSleepPlan {
    guard let stop, let current = queue.firstIndex(where: { $0.id == currentId }) else { return CastSleepPlan() }
    if case .at = stop, !looksAhead { return CastSleepPlan() }

    if repeatMode == .track || (repeatMode == .playlist && queue.count == 1) {
      let ends = now.addingTimeInterval(max(0, queue[current].duration - position))
      guard queue.count > 1 else { return CastSleepPlan(needsRepeatOff: true) }
      let next = queue[(current + 1) % queue.count]
      // With repeat off, nothing follows the queue's last song
      let mark = current + 1 < queue.count ? CastSleepMark(item: next.id, before: [currentId], reachedAt: ends) : nil
      return CastSleepPlan(mark: mark, needsRepeatOff: true)
    }

    var plan = CastSleepPlan()
    var before: Set<CastItemID> = []
    var index = current
    var ends = now.addingTimeInterval(max(0, queue[current].duration - position))
    while true {
      let playing = queue[index]
      before.insert(playing.id)
      let after = index + 1 < queue.count ? index + 1 : (repeatMode == .playlist ? 0 : nil)
      // The queue ends by itself first
      guard let after else { return CastSleepPlan() }
      let stopsHere: Bool
      switch stop {
      case .currentTrackEnd: stopsHere = true
      case .trackEnd(let last): stopsHere = playing.trackId == last
      case .at(let deadline): stopsHere = ends >= deadline
      }
      guard !before.contains(queue[after].id) else {
        // The song playing now can't be marked, but a queue heard from its top stops at its end with repeat off
        if after == 0 { return CastSleepPlan(needsRepeatOff: true) }
        if case .at = stop { return plan }
        return CastSleepPlan()
      }
      plan.mark = CastSleepMark(item: queue[after].id, before: before, reachedAt: ends)
      if stopsHere { return plan }
      index = after
      ends.addTimeInterval(queue[index].duration)
    }
  }
}
