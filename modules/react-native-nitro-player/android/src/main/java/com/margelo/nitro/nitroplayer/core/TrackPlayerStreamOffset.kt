@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.TrackPlayerState
import com.margelo.nitro.nitroplayer.media.AuthAwareHttpDataSourceFactory
import java.util.Locale

/** How far into a stream a seek to its start counts as already there. */
private const val STREAM_START_SLACK_MS = 500L

/** How close to its track's end a converted stream counts as having reached it. */
private const val STREAM_END_SLACK_MS = 5_000L

/** How much a stream has to play before its end can be a cut. One restarted where the song really ends plays less. */
private const val MIN_STREAM_PLAYED_MS = 1_000L

/** How far before a cut, or a song's end, a new stream starts: asked for a song from its very end, the server answers with an error. */
private const val STREAM_CUT_OVERLAP_MS = 500L

/** How long a stream has to play for the cuts before it to stop counting. */
private const val STREAM_PLAYED_ON_MS = 10_000L

/** How many cut streams in a row are picked up here before the app is told, so it can wait, retry or move on. */
private const val MAX_STREAM_CUT_RESTARTS = 3

/** How long a seek waits for a later one before its stream is asked for, so a drag on the bar asks for one stream. */
private const val STREAM_SEEK_WAIT_MS = 300L

/** Marks a converted stream's requests for [StreamLoadErrorPolicy]. Nothing is cached under it. */
internal const val STREAM_CACHE_KEY = "pocket-converted-stream"

// Converted streams. The server sends a conversion while it makes it, with no Content-Length and no byte ranges,
// so ExoPlayer can't seek one: every seek goes back to its start. A seek plays a new stream that starts at the
// target (`timeOffset`), and every position counts from the track's start.

/** The app marks a converted stream with `extraPayload.pocketSeeksByTimeOffset`. */
internal fun TrackItem.seeksByTimeOffset(): Boolean =
    try {
        extraPayload?.toHashMap()?.get("pocketSeeksByTimeOffset") == true
    } catch (_: Exception) {
        false
    }

/** A converted stream played from the network: a downloaded copy is a file and seeks like one. */
internal fun TrackPlayerCore.playsStream(track: TrackItem): Boolean =
    // A track still waiting for its address has no stream to restart
    !isCastingField && track.url.isNotEmpty() && track.seeksByTimeOffset() && downloadManager.getEffectiveUrl(track) == track.url

/**
 * True when the current item plays a converted stream. The media session asks many times an event, so finding the
 * track and reading its mark are kept per item; whether a downloaded copy plays instead is cheap and asked each time.
 */
internal fun TrackPlayerCore.currentPlaysStream(): Boolean {
    if (!isExoInitialized || isCastingField) return false
    val item = exo.currentMediaItem ?: return false
    if (item !== streamFlagItem) {
        streamFlagItem = item
        streamFlagTrack = getCurrentTrack()?.takeIf { it.url.isNotEmpty() && it.seeksByTimeOffset() }
    }
    val track = streamFlagTrack ?: return false
    return downloadManager.getEffectiveUrl(track) == track.url
}

/** After anything that can change which track the current item is, or what the app said about it. */
internal fun TrackPlayerCore.forgetStreamFlag() {
    streamFlagItem = null
    streamFlagTrack = null
}

/** The address to load for [track]: its stream from where the last seek restarted it. */
internal fun TrackPlayerCore.streamUrl(
    track: TrackItem,
    effectiveUrl: String,
): String {
    val offsetMs = streamOffsetsMs[track.id] ?: return effectiveUrl
    if (offsetMs <= 0 || !playsStream(track)) return effectiveUrl
    val separator = if (effectiveUrl.contains('?')) '&' else '?'
    return "$effectiveUrl${separator}timeOffset=${String.format(Locale.US, "%.3f", offsetMs / 1000.0)}"
}

/** Milliseconds into its track where [mediaItem]'s stream starts. The receiver plays whole files, so nothing while casting. */
internal fun TrackPlayerCore.streamOffsetMs(mediaItem: MediaItem?): Long = if (isCastingField) 0L else mediaItem?.let { streamOffsetsMs[extractTrackId(it.mediaId)] } ?: 0L

/** Where a seek still waiting to start its stream will put [mediaItem], if one is. */
internal fun TrackPlayerCore.pendingStreamSeekMs(mediaItem: MediaItem?): Long? {
    val (mediaId, targetMs) = pendingStreamSeek ?: return null
    return targetMs.takeIf { !isCastingField && mediaItem?.mediaId == mediaId }
}

/** Where the player is in the current track: where a waiting seek is about to put it, once one was asked for. */
internal fun TrackPlayerCore.trackPositionMs(): Long {
    val item = exo.currentMediaItem
    return pendingStreamSeekMs(item) ?: (exo.currentPosition + streamOffsetMs(item))
}

/**
 * Seeks the current converted stream to [positionMs]. ExoPlayer can't seek inside what it has of one, so every seek
 * is a new stream and a new conversion: only the last of a run of seeks asks for it, while the position shows each
 * target at once. False when the current item isn't a converted stream.
 */
internal fun TrackPlayerCore.seekStreamSoon(positionMs: Long): Boolean {
    val track = getCurrentTrack() ?: return false
    if (!playsStream(track)) return false
    val mediaId = exo.currentMediaItem?.mediaId ?: return false
    val target = streamTargetMs(track, positionMs)
    pendingStreamSeek = mediaId to target
    playerHandler.removeCallbacks(streamSeekRunnable)
    playerHandler.postDelayed(streamSeekRunnable, STREAM_SEEK_WAIT_MS)
    isManuallySeeked = true
    notifySeek(target / 1000.0, track.duration)
    return true
}

/** Starts the stream of a waiting seek now. */
internal fun TrackPlayerCore.flushStreamSeek() {
    val (mediaId, target) = pendingStreamSeek ?: return
    dropStreamSeek(null)
    if (!isExoInitialized || exo.currentMediaItem?.mediaId != mediaId) return
    if (!restartStreamAt(target, "seek")) exo.seekTo(target)
}

/** Forgets a waiting seek: the track changed, or something later decided where it plays from. */
internal fun TrackPlayerCore.dropStreamSeek(why: String?) {
    val (_, target) = pendingStreamSeek ?: return
    pendingStreamSeek = null
    playerHandler.removeCallbacks(streamSeekRunnable)
    if (why != null) NitroPlayerLogger.note("waiting seek dropped: reason=$why target=${NitroPlayerLogger.formatSeconds(target)}s")
}

/** Closes the swap of the last restart, when the player moves on to something else. */
internal fun TrackPlayerCore.endStreamSwap() {
    if (streamSwapItem != null && streamSwapSeen == 0) NitroPlayerLogger.note("stream swap was never reported by the player")
    streamSwapItem = null
    streamSwapSeen = 0
}

/**
 * Whether a playlist change onto [mediaItem] is the player reporting the last restart's swap. Told by the item
 * itself, so no report, or a second one, can make another change read as the swap.
 */
internal fun TrackPlayerCore.isStreamSwapReport(mediaItem: MediaItem): Boolean {
    val swap = streamSwapItem ?: return false
    if (mediaItem !== swap) {
        // A player that hands back a copy of the item: its first report is still known by what it plays
        val sameStream = streamSwapSeen == 0 && mediaItem.mediaId == swap.mediaId && mediaItem.localConfiguration?.uri == swap.localConfiguration?.uri
        if (!sameStream) return false
        if (!streamSwapMismatchNoted) {
            streamSwapMismatchNoted = true
            NitroPlayerLogger.note("stream swap reported with a copy of the item, matched by its stream instead")
        }
    }
    streamSwapSeen++
    if (streamSwapSeen > 1) NitroPlayerLogger.note("stream swap reported again: count=$streamSwapSeen")
    return true
}

/** The current track's length, 0 when unknown. A converted stream's own length runs from where it restarted. */
internal fun TrackPlayerCore.trackDurationMs(): Long {
    val known = getCurrentTrack()?.duration?.takeIf { it > 0 }
    if (known != null && currentPlaysStream()) return (known * 1000).toLong()
    return exo.duration.coerceAtLeast(0L)
}

/** Where a stream of [track] asked for at [positionMs] starts. */
private fun streamTargetMs(
    track: TrackItem,
    positionMs: Long,
): Long {
    val latest = if (track.duration > 0) (track.duration * 1000).toLong() - STREAM_CUT_OVERLAP_MS else positionMs
    return positionMs.coerceAtMost(latest).coerceAtLeast(0L)
}

/**
 * Makes the stream about to be built for [track] start [positionMs] into it, for a queue that starts on it
 * partway. False when it isn't a converted stream.
 */
internal fun TrackPlayerCore.startStreamAt(
    track: TrackItem,
    positionMs: Long,
): Boolean {
    if (!playsStream(track)) return false
    val target = streamTargetMs(track, positionMs)
    if (target > 0) streamOffsetsMs[track.id] = target else streamOffsetsMs.remove(track.id)
    return true
}

/**
 * Plays the current converted stream from [positionMs], keeping the track: nothing reads the swap as a track
 * change. False when the current item isn't one. [updated] is the current track as just changed by the app,
 * before the queue holds it.
 */
internal fun TrackPlayerCore.restartStreamAt(
    positionMs: Long,
    reason: String,
    updated: TrackItem? = null,
): Boolean {
    // Whatever asks for a stream now has decided where the track plays from
    dropStreamSeek(if (reason == "seek") null else reason)
    val track = updated ?: getCurrentTrack() ?: return false
    if (!playsStream(track)) return false
    val index = exo.currentMediaItemIndex
    val current = exo.currentMediaItem ?: return false
    if (index < 0) return false
    val target = streamTargetMs(track, positionMs)
    NitroPlayerLogger.log("TrackPlayerCore") { "Restarting '${track.title}' at ${target / 1000}s" }
    if (target > 0) streamOffsetsMs[track.id] = target else streamOffsetsMs.remove(track.id)
    val item = makeMediaItem(track, current.mediaId)
    if (item.localConfiguration?.uri == current.localConfiguration?.uri) {
        // A stream still opening at the target already starts there
        if (exo.playbackState != Player.STATE_IDLE && exo.currentPosition < STREAM_START_SLACK_MS) {
            NitroPlayerLogger.note("stream restart skipped, already opening there: reason=$reason id=${track.id} at=${NitroPlayerLogger.formatSeconds(target)}s")
            notifySeek(target / 1000.0, track.duration)
            return true
        }
        // ExoPlayer's seek to the start of a stream that has moved on asks for it again
        exo.seekTo(0)
    } else {
        endStreamSwap()
        streamSwapItem = item
        exo.replaceMediaItem(index, item)
    }
    NitroPlayerLogger.note("stream restart: reason=$reason id=${track.id} at=${NitroPlayerLogger.formatSeconds(target)}s asked=${NitroPlayerLogger.formatSeconds(positionMs)}s state=${exo.playbackState}")
    // After an error ExoPlayer sits idle until prepared again
    exo.prepare()
    isManuallySeeked = true
    notifySeek(target / 1000.0, track.duration)
    return true
}

/**
 * Prepares the player again. Idle, it has dropped what it loaded, and a converted stream prepared as it is would
 * start over from its first byte: it comes back as a new stream from where it stopped instead.
 */
internal fun TrackPlayerCore.prepareAgain(
    reason: String,
    updated: TrackItem? = null,
) {
    if (exo.playbackState == Player.STATE_IDLE && exo.mediaItemCount > 0) {
        if (restartStreamAt(trackPositionMs(), reason, updated)) return
        NitroPlayerLogger.note("idle prepare: reason=$reason at=${NitroPlayerLogger.formatSeconds(exo.currentPosition)}s")
    }
    exo.prepare()
}

/**
 * ExoPlayer takes a stream of unknown length for a live one: when its connection drops, it plays out the buffer and
 * loads the stream again, so the song starts over. A converted stream that drops fails instead, once the buffer has
 * played, and comes back where it stopped. One that never started can be loaded again.
 */
@UnstableApi
internal class StreamLoadErrorPolicy : DefaultLoadErrorHandlingPolicy() {
    override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        val load = loadErrorInfo.loadEventInfo
        // Both ways of knowing a stream and what it delivered: either alone depends on how ExoPlayer fills these in
        val stream = load.dataSpec.key == STREAM_CACHE_KEY || AuthAwareHttpDataSourceFactory.isStream(load.dataSpec)
        val delivered = maxOf(load.bytesLoaded, AuthAwareHttpDataSourceFactory.streamBytesDelivered(load.dataSpec))
        if (stream && delivered > 0 && load.bytesLoaded <= 0 && !bytesMismatchNoted) {
            bytesMismatchNoted = true
            NitroPlayerLogger.note("load error reports no bytes for a stream that delivered $delivered: counting them here")
        }
        val delayMs = if (stream && delivered > 0) C.TIME_UNSET else super.getRetryDelayMsFor(loadErrorInfo)
        if (stream || delayMs == C.TIME_UNSET) {
            // The class and the status only: an exception's message can hold the address
            val error = loadErrorInfo.exception
            val status = (error as? HttpDataSource.InvalidResponseCodeException)?.responseCode
            val verdict = if (delayMs == C.TIME_UNSET) "fail" else "retry in ${delayMs}ms"
            NitroPlayerLogger.note("load error: stream=$stream error=${error.javaClass.simpleName}${status?.let { " http=$it" } ?: ""} bytes=${load.bytesLoaded} try=${loadErrorInfo.errorCount} verdict=$verdict")
        }
        return delayMs
    }

    @Volatile private var bytesMismatchNoted = false
}

/**
 * A proxy can end a converted stream cleanly when the server drops it, which looks like the end of the song. So the
 * player pauses at a stream's end until the whole stream has loaded and is known to reach its track's end.
 */
@OptIn(UnstableApi::class)
internal fun TrackPlayerCore.updatePauseAtStreamEnd() {
    if (!isExoInitialized) return
    val player = exo.player as? ExoPlayer ?: return
    val holds = currentPlaysStream() && !streamReachesEnd()
    if (player.pauseAtEndOfMediaItems != holds) {
        player.pauseAtEndOfMediaItems = holds
        NitroPlayerLogger.note("hold at stream end: ${if (holds) "on" else "off"} id=${getCurrentTrack()?.id}")
    }
}

private fun TrackPlayerCore.streamReachesEnd(): Boolean {
    // Unknown until the stream has loaded
    if (exo.duration == C.TIME_UNSET) return false
    val trackMs = ((getCurrentTrack()?.duration ?: 0.0) * 1000).toLong()
    return streamOffsetMs(exo.currentMediaItem) + exo.duration >= trackMs - STREAM_END_SLACK_MS
}

/** What became of a converted stream the player paused at the end of. */
internal enum class CutStream {
    /** It was the song's end, or not a cut stream at all: the queue moves on. */
    OVER,

    /** A new stream carries the song on. */
    RESUMED,

    /** Too many cuts in a row: the player stays where it stopped and the app was told. */
    GAVE_UP,
}

/** Carries on a converted stream cut short where the player paused at its end. */
internal fun TrackPlayerCore.resumeCutStream(): CutStream {
    // Stopped by the give-up below, whose own events still arrive
    if (exo.playbackState == Player.STATE_IDLE) return CutStream.GAVE_UP
    if (exo.playWhenReady || !currentPlaysStream() || streamReachesEnd()) return CutStream.OVER
    if (pendingStreamSeek != null) {
        // The stream ended before a waiting seek started its own: that one carries the song on
        flushStreamSeek()
        exo.play()
        return CutStream.RESUMED
    }
    val id = getCurrentTrack()?.id
    val playedMs = exo.currentPosition
    val atMs = trackPositionMs()
    if (playedMs < MIN_STREAM_PLAYED_MS) {
        NitroPlayerLogger.note("stream ended under 1s, song taken as over: id=$id at=${NitroPlayerLogger.formatSeconds(atMs)}s played=${NitroPlayerLogger.formatSeconds(playedMs)}s")
        return CutStream.OVER
    }
    if (playedMs >= STREAM_PLAYED_ON_MS) streamCutRestarts = 0
    if (streamCutRestarts >= MAX_STREAM_CUT_RESTARTS) {
        NitroPlayerLogger.note("stream cut, budget spent, STOPPED/ERROR to the app: id=$id at=${NitroPlayerLogger.formatSeconds(atMs)}s played=${NitroPlayerLogger.formatSeconds(playedMs)}s cuts=$streamCutRestarts")
        // Idle, as after an error: the app's retry, or a tap on play, asks for a new stream from here.
        // The count stays, so the next short stream goes straight to the app too.
        exo.player.stop()
        lastEmittedPlaybackState = TrackPlayerState.STOPPED
        notifyPlaybackStateChange(TrackPlayerState.STOPPED, Reason.ERROR)
        return CutStream.GAVE_UP
    }
    NitroPlayerLogger.note("stream cut: id=$id at=${NitroPlayerLogger.formatSeconds(atMs)}s played=${NitroPlayerLogger.formatSeconds(playedMs)}s cuts=${streamCutRestarts + 1}/$MAX_STREAM_CUT_RESTARTS")
    if (!restartStreamAt(atMs - STREAM_CUT_OVERLAP_MS, "cut")) return CutStream.OVER
    streamCutRestarts++
    exo.play()
    return CutStream.RESUMED
}

/** Back to the current track's start: a converted stream restarted partway asks for its first part again. */
internal fun TrackPlayerCore.seekToTrackStart() {
    if (!restartStreamAt(0, "track start")) exo.seekTo(0)
}
