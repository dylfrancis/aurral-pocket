@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import androidx.media3.common.MediaItem
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.RepeatMode

/**
 * A sleep timer: one stop, at a time or at a track's end. It runs here because Android stops the app's own timers once
 * it's in the background. Everything runs on the player (main) looper.
 */
internal sealed interface SleepStop {
    /** On the clock that runs on while the phone sleeps ([SystemClock.elapsedRealtime]). */
    data class At(
        val realtimeMs: Long,
    ) : SleepStop

    /** Whichever track is playing by then. */
    data object CurrentTrackEnd : SleepStop

    data class TrackEnd(
        val trackId: String,
    ) : SleepStop
}

/** How often the volume steps down during the fade. */
private const val SLEEP_FADE_STEP_MS = 100L

/** A timer this far past its time ran out while the phone slept, and has nothing left to stop. */
private const val SLEEP_SPENT_MS = 2_000L

/** How long a receiver may take to load the song it was skipped onto, and pause. */
private const val CAST_SKIP_PAUSE_MS = 10_000L

/** Longer than any timer the app offers, so a wake lock is never left behind. */
private const val SLEEP_WAKE_LOCK_MS = 6 * 60 * 60 * 1000L

/** Replaces the sleep timer, or turns it off with null. */
internal fun TrackPlayerCore.setSleepStopOnQueue(
    stop: SleepStop?,
    fadeMs: Long = 0,
) {
    NitroPlayerLogger.note("sleep timer set stop=${stop ?: "off"}")
    sleepStop = stop
    sleepFadeMs = fadeMs
    applySleepTimer()
}

/** After the timer, or where it plays, changed. */
internal fun TrackPlayerCore.applySleepTimer() {
    updatePauseAtStreamEnd()
    applyBackendRepeatMode()
    syncCastSleepMark()
    applyLocalVolume()
    updateSleepWakeLock()
    sleepTick()
}

internal fun TrackPlayerCore.sleepTick() {
    playerHandler.removeCallbacks(sleepRunnable)
    val stop = sleepStop as? SleepStop.At ?: return
    val leftMs = stop.realtimeMs - SystemClock.elapsedRealtime()
    if (leftMs <= 0) {
        endSleepTimer(pausing = isExoInitialized && exo.playWhenReady)
        return
    }
    if (leftMs <= sleepFadeMs) applyLocalVolume()
    playerHandler.postDelayed(sleepRunnable, if (leftMs > sleepFadeMs) leftMs - sleepFadeMs else minOf(leftMs, SLEEP_FADE_STEP_MS))
}

/** How much of the volume the fade leaves. Squared, as an even fade sounds like it falls away only at its end. */
internal fun TrackPlayerCore.sleepFadeVolume(): Float {
    val stop = sleepStop as? SleepStop.At ?: return 1f
    if (sleepFadeMs <= 0 || isCastingField) return 1f
    val share = ((stop.realtimeMs - SystemClock.elapsedRealtime()).toFloat() / sleepFadeMs).coerceIn(0f, 1f)
    return share * share
}

internal fun TrackPlayerCore.endSleepTimer(pausing: Boolean) {
    NitroPlayerLogger.note("sleep timer ended pausing=$pausing")
    sleepStop = null
    onSleepTimerEndListeners.forEach { it() }
    if (pausing) {
        stoppedToSleep = true
        pauseOnQueue()
    }
    applySleepTimer()
}

internal fun TrackPlayerCore.sleepsAtEndOf(item: MediaItem?): Boolean =
    when (val stop = sleepStop) {
        is SleepStop.CurrentTrackEnd -> item != null
        is SleepStop.TrackEnd -> item != null && extractTrackId(item.mediaId) == stop.trackId
        is SleepStop.At, null -> false
    }

/** The player paused at the end of the track the timer stops after: the next one waits at its start. */
internal fun TrackPlayerCore.sleepAtTrackEnd() {
    endSleepTimer(pausing = true)
    // Already paused, so nothing else reports it
    updateJsKeepAlive()
    emitStateChange()
    if (currentRepeatMode == RepeatMode.TRACK && !isTransientPlayOut()) {
        seekToTrackStart()
        return
    }
    if (!exo.hasNextMediaItem()) rebuildQueueFromCurrentPosition()
    if (exo.hasNextMediaItem()) exo.seekToNext()
}

/** Playback started. The phone can sleep through a paused timer's time, which must not stop what's played later. */
internal fun TrackPlayerCore.settleSleepOnPlay() {
    stoppedToSleep = false
    val stop = sleepStop as? SleepStop.At ?: return
    // Its delay stood still while the phone slept, so it's set again
    if (SystemClock.elapsedRealtime() - stop.realtimeMs > SLEEP_SPENT_MS) endSleepTimer(pausing = false) else sleepTick()
}

// ── Casting ───────────────────────────────────────────────────────────────

/** Only a playing ExoPlayer keeps the phone awake; the clock has to run while a receiver plays instead. */
private fun TrackPlayerCore.updateSleepWakeLock() {
    val holds = sleepStop != null && isCastingField
    if (holds && sleepWakeLock == null) {
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        sleepWakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NitroPlayer:sleepTimer").apply { acquire(SLEEP_WAKE_LOCK_MS) }
    } else if (!holds) {
        sleepWakeLock?.let { if (it.isHeld) it.release() }
        sleepWakeLock = null
    }
}

/**
 * While the last song plays, has the receiver pause on reaching the one after it: paused from here, its first moment
 * would be heard.
 */
internal fun TrackPlayerCore.syncCastSleepMark() {
    // The timeline is stale until the receiver reports the change on its way
    if (!isCastingField || !isExoInitialized || castLoadInFlight) return
    val timeline = exo.player.currentTimeline
    val current = exo.currentMediaItemIndex
    val next = current + 1
    val wanted = if (next < timeline.periodCount && sleepsAtEndOf(exo.currentMediaItem)) timeline.getUidOfPeriod(next) else null
    if (wanted != sleepMarkUid) {
        sleepMarkUid?.let { staleSleepMarks += it }
        sleepMarkUid = wanted
        if (wanted != null) {
            staleSleepMarks -= wanted
            castSessionController?.setAutoplay(wanted, exo.getMediaItemAt(next), false)
        }
    }
    undoStaleSleepMarks()
}

/** Before a skip onto the marked song, which has to play. */
internal fun TrackPlayerCore.unmarkCastSleep() {
    sleepMarkUid?.let { staleSleepMarks += it }
    sleepMarkUid = null
    undoStaleSleepMarks()
}

/** Has the receiver play on from songs marked before. The one it's on waits, as an update would start it over. */
private fun TrackPlayerCore.undoStaleSleepMarks() {
    if (staleSleepMarks.isEmpty()) return
    val timeline = exo.player.currentTimeline
    val current = exo.currentMediaItemIndex
    val indexByUid = (0 until timeline.periodCount).associateBy { timeline.getUidOfPeriod(it) }
    staleSleepMarks.retainAll(indexByUid.keys)
    staleSleepMarks.filter { indexByUid[it] != current }.forEach { uid ->
        staleSleepMarks -= uid
        castSessionController?.setAutoplay(uid, exo.getMediaItemAt(indexByUid.getValue(uid)), true)
    }
}

/** A skip from the notification goes straight to the receiver, which then pauses on the marked song. */
internal fun TrackPlayerCore.noteSkipOntoCastSleepMark() {
    if (!isCastingField || sleepMarkUid == null || !exo.playWhenReady) return
    val timeline = exo.player.currentTimeline
    if (exo.currentMediaItemIndex < timeline.periodCount && timeline.getUidOfPeriod(exo.currentMediaItemIndex) == sleepMarkUid) {
        castSkipPlaysOnUntilMs = SystemClock.elapsedRealtime() + CAST_SKIP_PAUSE_MS
        unmarkCastSleep()
    }
}

/** Plays on when the receiver paused for a skip onto the marked song. */
internal fun TrackPlayerCore.undoCastSleepMarkPause(): Boolean {
    if (SystemClock.elapsedRealtime() >= castSkipPlaysOnUntilMs) return false
    castSkipPlaysOnUntilMs = 0L
    exo.play()
    return true
}
