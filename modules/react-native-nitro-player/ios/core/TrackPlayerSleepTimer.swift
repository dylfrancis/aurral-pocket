//
//  TrackPlayerSleepTimer.swift
//  NitroPlayer
//
//  A sleep timer: one stop, at a time or at a track's end. It runs here because iOS stops the app's own
//  timers once it's in the background. While casting, CastSessionManager has the receiver stop instead.
//

import AVFoundation
import Foundation

enum SleepStop: Equatable {
  case at(Date)
  /// Whichever track is playing by then.
  case currentTrackEnd
  case trackEnd(String)
}

/// How often the volume steps down during the fade.
private let sleepFadeStep: TimeInterval = 0.1
/// The pause takes a moment to be heard; turned back up at once, the music would blip.
private let sleepVolumeReturn: TimeInterval = 0.5

/// Everything here runs on playerQueue unless noted.
extension TrackPlayerCore {
  /// Replaces the sleep timer, or turns it off with nil.
  func setSleepStopOnQueue(_ stop: SleepStop?, fade: TimeInterval = 0) {
    NitroPlayerLogger.note("sleep timer set stop=\(stop.map { "\($0)" } ?? "off")")
    sleepClock?.cancel()
    sleepClock = nil
    sleepStop = stop
    sleepFade = fade
    player?.volume = appVolume
    updateActionAtItemEnd()
    castManager?.setSleepStop(stop)
    sleepTick()
  }

  /// How much of the app's volume the fade leaves. Squared, as an even fade sounds like it falls away only at its end.
  var sleepFadeVolume: Float {
    guard case .at(let deadline)? = sleepStop, sleepFade > 0, !isCasting else { return 1 }
    let share = Float(max(0, min(1, deadline.timeIntervalSinceNow / sleepFade)))
    return share * share
  }

  private func sleepTick() {
    guard case .at(let deadline)? = sleepStop else { return }
    let left = deadline.timeIntervalSinceNow
    guard left > 0 else {
      if isCasting { castManager?.sleepDeadlinePassed() } else { endSleepTimer(pausing: intendedToPlay) }
      return
    }
    player?.volume = appVolume * sleepFadeVolume
    let wait = left > sleepFade ? left - sleepFade : (isCasting ? left : min(left, sleepFadeStep))
    let work = DispatchWorkItem { [weak self] in self?.sleepTick() }
    sleepClock = work
    // Wall time runs on while the phone sleeps, as when paused
    playerQueue.asyncAfter(wallDeadline: .now() + wait, execute: work)
  }

  func endSleepTimer(pausing: Bool) {
    NitroPlayerLogger.note("sleep timer ended pausing=\(pausing)")
    sleepClock?.cancel()
    sleepClock = nil
    sleepStop = nil
    castManager?.setSleepStop(nil)
    onSleepTimerEndListeners.forEach { $0() }
    if pausing {
      stoppedToSleep = true
      pauseInternal()
    }
    playerQueue.asyncAfter(deadline: .now() + sleepVolumeReturn) { [weak self] in
      guard let self, self.sleepStop == nil else { return }
      self.player?.volume = self.appVolume
    }
  }

  /// Before a play. A timer can run out while iOS has the paused app suspended, and must not stop what's played
  /// once it's back.
  func settleSleepOnPlay() {
    if case .at(let deadline)? = sleepStop, !intendedToPlay, deadline <= Date() { endSleepTimer(pausing: false) }
    guard stoppedToSleep else { return }
    stoppedToSleep = false
    if sleepStop == nil { player?.volume = appVolume }
  }

  func sleepsAtEnd(of item: AVPlayerItem?) -> Bool {
    guard let trackId = item?.trackId else { return false }
    switch sleepStop {
    case .currentTrackEnd?: return true
    case .trackEnd(let last)?: return trackId == last
    case .at?, nil: return false
    }
  }

  // MARK: - Casting (called on the main thread)

  /// The receiver has stopped for the timer, or was past needing it. The app hears first, as the receiver's
  /// state is about to reach it from the same thread.
  func castSleepEnded(_ stop: SleepStop?, playing: Bool) {
    NitroPlayerLogger.note("sleep timer ended while casting playing=\(playing)")
    onSleepTimerEndListeners.forEach { $0() }
    playerQueue.async { [weak self] in
      guard let self, self.sleepStop == stop else { return }
      self.sleepClock?.cancel()
      self.sleepClock = nil
      self.sleepStop = nil
      if self.isCasting { self.intendedToPlay = playing }
    }
  }

  /// Time's up while casting: the timer now waits for the end of the song playing.
  func castSleepWaitsForTrackEnd() {
    playerQueue.async { [weak self] in
      guard let self, case .at? = self.sleepStop else { return }
      self.sleepStop = .currentTrackEnd
      self.updateActionAtItemEnd()
    }
  }
}
