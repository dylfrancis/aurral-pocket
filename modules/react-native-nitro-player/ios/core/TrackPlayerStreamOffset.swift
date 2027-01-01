//
//  TrackPlayerStreamOffset.swift
//  NitroPlayer
//
//  Converted streams. The server sends a conversion while it makes it, with no Content-Length
//  and no byte ranges, so AVFoundation plays it as a live item: it seeks only within what has
//  arrived. A seek past that plays a new stream that starts at the target (`timeOffset`), and
//  every position counts from the track's start.
//

import AVFoundation
import Foundation
import MediaPlayer

private var streamOffsetKey: UInt8 = 0
/// How close to its track's end a converted stream counts as having reached it.
private let streamEndSlack: Double = 5
/// How much a stream has to play before its end can be a dropped connection. One restarted where
/// the song really ends plays less.
private let minimumStreamPlayed: Double = 1
/// How far before a cut, or a song's end, a new stream starts. Asked for a song from its very
/// end, the server answers with an error.
private let streamCutOverlap: Double = 0.5
/// Bumped by every seek on a converted stream, so a native seek that comes back unfinished
/// restarts the stream only when no later seek replaced it. Read and written on playerQueue.
private var streamSeekGeneration = 0
/// The seek, by its generation, that AVFoundation last finished. Read and written on playerQueue.
private var streamSeekLanded = 0
/// The loaded range of a stream is an estimate that reads short of what has arrived, by about a
/// seventh in tests. A seek this far past it is tried in place before a new stream is asked for.
private let loadedRangeSlack: Double = 1.25
/// How long a seek past the loaded range has to land before the stream restarts there instead.
private let slackSeekWait: TimeInterval = 2
/// The furthest a converted stream is read ahead, so a long mix doesn't sit in memory whole. A
/// stream longer than this, or of unknown length, can still be asked for again past it, and then
/// starts over.
private let maxStreamReadAhead: Double = 1800

extension AVPlayerItem {
  /// Seconds into the track where this item's stream starts.
  var streamOffset: Double {
    get { objc_getAssociatedObject(self, &streamOffsetKey) as? Double ?? 0 }
    set { objc_setAssociatedObject(self, &streamOffsetKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
  }

  /// Where the item is in its track.
  var trackTimeSeconds: Double { currentTime().seconds + streamOffset }
}

extension TrackPlayerCore {
  /// The app marks a converted stream with `extraPayload.pocketSeeksByTimeOffset`. A downloaded
  /// copy of the track is a file and seeks like one.
  func seeksByTimeOffset(_ track: TrackItem) -> Bool {
    (track.extraPayload?.toDictionary()["pocketSeeksByTimeOffset"] as? Bool) == true
      && !DownloadManagerCore.shared.getEffectiveUrl(track: track).hasPrefix("/")
  }

  /// The length to report for `item`. A converted stream reads as live, and its own length runs
  /// from where it restarted, so it reports its track's. NaN while unknown.
  func trackDurationSeconds(of item: AVPlayerItem) -> Double {
    if let track = getCurrentTrack(), track.id == item.trackId, track.duration > 0,
      seeksByTimeOffset(track)
    {
      return track.duration
    }
    return item.readyDurationSeconds
  }

  /// How far ahead to read `track`. A converted stream is read to its end, up to
  /// `maxStreamReadAhead`. Left to choose (0), AVFoundation lets the connection go once it has
  /// enough ahead, or a proxy closes it while idle, and it asks for the stream again later. With
  /// no byte ranges that request starts at the song's beginning, and AVFoundation plays it on
  /// from where it was, so the song starts over audibly while the clock carries on.
  func forwardBufferDuration(for track: TrackItem) -> Double {
    guard seeksByTimeOffset(track) else { return 0 }
    return track.duration > 0 ? min(track.duration, maxStreamReadAhead) : maxStreamReadAhead
  }

  /// The current item and its track, when it plays a converted stream.
  private func currentStream() -> (item: AVPlayerItem, track: TrackItem)? {
    guard !isCasting, let item = player?.currentItem, let id = item.trackId,
      let track = findTrackById(id), seeksByTimeOffset(track)
    else { return nil }
    return (item, track)
  }

  /// An item for the track's converted stream, starting `position` seconds in.
  func makeStreamItem(for track: TrackItem, startingAt position: Double) -> AVPlayerItem? {
    let latest = track.duration > 0 ? track.duration - streamCutOverlap : position
    let offset = max(0, min(position, latest))
    let address =
      offset > 0
      ? track.url + (track.url.contains("?") ? "&" : "?") + "timeOffset=" + String(format: "%.3f", offset)
      : track.url
    guard let url = URL(string: address) else { return nil }
    let item = AVPlayerItem(asset: makeAsset(for: track, url: url, isLocal: false))
    item.preferredForwardBufferDuration = forwardBufferDuration(for: track)
    item.canUseNetworkResourcesForLiveStreamingWhilePaused = true
    item.trackId = track.id
    item.streamOffset = offset
    EqualizerCore.shared.applyAudioMix(to: item)
    return item
  }

  /// Seeks a converted stream: within what has arrived like any item, past it by restarting the
  /// stream at `position`. False when the current item isn't one. Must be called on playerQueue.
  func seekStream(to position: Double) -> Bool {
    guard let player, let current = currentStream() else { return false }
    let item = current.item
    let target = max(0, position)
    streamSeekGeneration += 1
    let generation = streamSeekGeneration
    let local = target - item.streamOffset
    let time = CMTime(seconds: local, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    let withinLoaded = item.loadedTimeRanges.contains {
      CMTimeRangeContainsTime($0.timeRangeValue, time: time)
    }
    let loadedEnd = item.loadedTimeRanges
      .map { CMTimeRangeGetEnd($0.timeRangeValue).seconds }.filter { $0.isFinite }.max() ?? 0
    let arrived =
      item.status == .readyToPlay && local >= 0 && !mayHaveLostStream
      && (withinLoaded || (loadedEnd > 0 && local <= loadedEnd * loadedRangeSlack))
    guard arrived else {
      // A stream still opening at the target already starts there. A failed one starts over.
      if item.status == .unknown, abs(local) < 0.5 { return true }
      return restartStream(at: target, reason: "seek")
    }
    isManuallySeeked = true
    player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] finished in
      self?.playerQueue.async {
        guard let self else { return }
        guard finished else {
          // AVFoundation turned down a seek into data it has: ask for the stream from there.
          if generation == streamSeekGeneration, self.player?.currentItem === item {
            self.restartStream(at: target, reason: "seek refused")
          }
          return
        }
        streamSeekLanded = generation
        self.showElapsed(target)
      }
    }
    if !withinLoaded {
      // The data may really not be there yet, and the seek then waits on it for as long as it takes.
      playerQueue.asyncAfter(deadline: .now() + slackSeekWait) { [weak self] in
        guard let self, generation == streamSeekGeneration, streamSeekLanded != generation,
          self.player?.currentItem === item
        else { return }
        self.restartStream(at: target, reason: "seek past loaded")
      }
    }
    return true
  }

  /// Replaces the current converted stream with one that starts at `position`. The track carries
  /// on, so nothing reads it as a track change. Must be called on playerQueue.
  @discardableResult
  func restartStream(at position: Double, reason: String) -> Bool {
    guard let player, let current = currentStream(),
      let item = makeStreamItem(for: current.track, startingAt: position)
    else { return false }
    let target = item.streamOffset
    NitroPlayerLogger.log("TrackPlayerCore", "⏩ Restarting '\(current.track.title)' at \(Int(target))s")
    NitroPlayerLogger.note(
      "stream restart track=\(current.track.id) at=\(Int(target))s from=\(Int(current.item.trackTimeSeconds))s length=\(Int(current.track.duration))s reason=\(reason)")
    pendingSeekItem = nil
    replaceCurrentSong(with: item, on: player)
    lastKnownPosition = target
    isManuallySeeked = true
    notifySeek(target, current.track.duration)
    showElapsed(target)
    if intendedToPlay, !isInterrupted {
      // A new stream starts with an empty buffer: wait for it rather than stall at once.
      player.automaticallyWaitsToMinimizeStalling = true
      player.rate = Float(currentPlaybackSpeed)
    }
    return true
  }

  /// Notes when the current item is first seen paused, also one that was never played. Must be called on playerQueue.
  func timePause() {
    guard let player, player.timeControlStatus == .paused else { return }
    resumedAt = nil
    if pausedSince == nil || pausedItem !== player.currentItem {
      pausedItem = player.currentItem
      pausedSince = Date()
    }
  }

  /// Ends the pause once the song moves on from one tick to the next. A play alone doesn't show that the stream is
  /// still there: the player can wait, or read `.playing` with nothing to play. Must be called on playerQueue.
  func endPauseOncePlaying(at position: Double) {
    if let resumedAt, position > resumedAt, !isManuallySeeked {
      pausedItem = nil
      pausedSince = nil
    }
    resumedAt = position
  }

  /// Whether a pause was long enough for iOS to have dropped what a stream had loaded. The item shows no sign of
  /// it. Offline there's no new stream to be had, and what's loaded may still be there. A new item can be current
  /// before `timePause` hears of it, and the time is then still the old one's.
  private var mayHaveLostStream: Bool {
    guard let pausedSince, pausedItem === player?.currentItem, lastPathStatus == .satisfied else { return false }
    return Date().timeIntervalSince(pausedSince) >= Constants.streamPauseLimit
  }

  /// AVFoundation asks for a lost stream again from its start, as in `forwardBufferDuration`, so a play after a long
  /// pause starts a new one at the song's place. False when there's no need. Must be called on playerQueue.
  func restartStreamAfterLongPause() -> Bool {
    mayHaveLostStream && restartStreamInPlace(reason: "long pause")
  }

  /// Must be called on playerQueue.
  func restartStreamInPlace(reason: String) -> Bool {
    guard let item = currentStream()?.item else { return false }
    let position = item.trackTimeSeconds
    return restartStream(at: position.isFinite ? position : lastKnownPosition, reason: reason)
  }

  private func isNearEnd(_ item: AVPlayerItem, of track: TrackItem) -> Bool {
    track.duration > 0 && item.trackTimeSeconds >= track.duration - streamEndSlack
  }

  /// A dropped connection ends a converted stream like the end of its song, or with an error, and
  /// the player would move on or drop the item. So it pauses there instead, until the song is
  /// nearly over and the next one has to follow without a gap. Likewise until any song has opened:
  /// one that fails to can be tried again, or the app can find it another source. And when the next
  /// one failed in the queue: iOS would pass over it, and it's worth another try at its turn. Must be
  /// called on playerQueue.
  func updateActionAtItemEnd() {
    guard let player else { return }
    let holds = sleepsAtEnd(of: player.currentItem)
      || currentStream().map { !isNearEnd($0.item, of: $0.track) } ?? false
      || player.currentItem.map { $0.status != .readyToPlay } ?? false
      || player.items().dropFirst().first?.status == .failed
    let action: AVPlayer.ActionAtItemEnd = holds ? .pause : .advance
    if player.actionAtItemEnd != action { player.actionAtItemEnd = action }
  }

  /// Picks up from a converted stream the player paused at. True when the stream was cut short,
  /// and the song carries on in a new one. Otherwise the song is over and the player moves on.
  /// Must be called on playerQueue.
  func resumeCutStream(_ item: AVPlayerItem, failed: Bool) -> Bool {
    guard let player, player.actionAtItemEnd == .pause, let current = currentStream(),
      current.item === item
    else { return false }
    let played = item.currentTime().seconds
    let hasPlayed = played >= minimumStreamPlayed
    guard !isNearEnd(item, of: current.track), failed || (current.track.duration > 0 && hasPlayed) else {
      NitroPlayerLogger.note(
        "stream ended track=\(current.track.id) at=\(Int(item.trackTimeSeconds))s played=\(Int(played))s length=\(Int(current.track.duration))s")
      // Moving on is then up to the caller, paused
      if sleepsAtEnd(of: item) { return false }
      player.advanceToNextItem()
      if intendedToPlay, !isInterrupted { player.rate = Float(currentPlaybackSpeed) }
      return false
    }
    let position = played.isFinite ? item.trackTimeSeconds : lastKnownPosition
    NitroPlayerLogger.log("TrackPlayerCore", "✂️ '\(current.track.title)' was cut short at \(Int(position))s")
    // The player's own pause at the cut must read as buffering, not as the listener's.
    isRecoveringFromStall = intendedToPlay
    guard restartStream(at: position - streamCutOverlap, reason: failed ? "went quiet" : "cut short")
    else { return false }
    emitStateChange()
    // Offline, or when the stream keeps dropping, the app may play something else.
    if !hasPlayed || lastPathStatus != .satisfied { notifyPlaybackStateChange(.stopped, .error) }
    return true
  }

  /// The lock screen counts on from the elapsed time it was last given.
  private func showElapsed(_ position: Double) {
    let rate = Double(player?.rate ?? 0)
    DispatchQueue.main.async {
      guard var info = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
      info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
      info[MPNowPlayingInfoPropertyPlaybackRate] = rate
      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
  }
}
