@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import android.content.Context
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import com.margelo.nitro.nitroplayer.media.AuthAwareHttpDataSourceFactory
import com.margelo.nitro.nitroplayer.media.StaleHeadException

/**
 * Tries for a paused song whose server is away, 5 s apart: about 10 minutes. A song that should be playing has no limit
 * here, as it can fail many times while the one before it still plays. ExoPlayer ends it after 10 minutes of buffering.
 */
private const val PAUSED_WAIT_TRIES = 120

/** A waiting song's failures are noted about once a minute. */
private const val NOTED_EVERY_TRIES = 12

/**
 * Decides what the loader does about a failed request.
 *
 * A song whose server is away ([isServerAway]) is tried again every few seconds. The player keeps buffering meanwhile:
 * the song holds its place in the queue, the phone stays awake for the next try, and a car shows no error. A song on
 * the phone that comes up next plays instead.
 *
 * ExoPlayer takes a stream of unknown length for a live one: when its connection drops, it plays out the buffer and
 * loads the stream again, so the song starts over. A converted stream that drops fails instead, once the buffer has
 * played, and comes back where it stopped. One that never started can be loaded again.
 */
@UnstableApi
internal class LoadErrorPolicy(
    private val context: Context,
) : DefaultLoadErrorHandlingPolicy(),
    Player.Listener {
    // Written on the main thread, where the player's events arrive, and read on the playback thread, where loads fail
    @Volatile private var meansToPlay = false

    @Volatile private var phoneSongIsNext = false

    @Volatile private var serverErrorsInARow = 0

    @Volatile private var bytesMismatchNoted = false

    // Only used on the playback thread
    private var waitsForServer = false

    override fun onEvents(
        player: Player,
        events: Player.Events,
    ) {
        meansToPlay = player.playWhenReady
        phoneSongIsNext = player.movesOnToPhoneSong()
    }

    override fun onPlayerError(error: PlaybackException) {
        if (error.cause.httpStatus() == HTTP_SERVER_ERROR) serverErrorsInARow++
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) serverErrorsInARow = 0
    }

    override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        // Trying again would read the new file on from where the old one's head ends: handlePlayerError loads it anew
        if (loadErrorInfo.exception is StaleHeadException) return C.TIME_UNSET
        val load = loadErrorInfo.loadEventInfo
        // Both ways of knowing a stream and what it delivered: either alone depends on how ExoPlayer fills these in
        val stream = load.dataSpec.key == STREAM_CACHE_KEY || AuthAwareHttpDataSourceFactory.isStream(load.dataSpec)
        val delivered = maxOf(load.bytesLoaded, AuthAwareHttpDataSourceFactory.streamBytesDelivered(load.dataSpec))
        if (stream && delivered > 0 && load.bytesLoaded <= 0 && !bytesMismatchNoted) {
            bytesMismatchNoted = true
            NitroPlayerLogger.note("load error reports no bytes for a stream that delivered $delivered: counting them here")
        }
        val error = loadErrorInfo.exception
        val tries = loadErrorInfo.errorCount
        val delayMs = if (stream && delivered > 0) C.TIME_UNSET else super.getRetryDelayMsFor(loadErrorInfo)
        // The app retries a converted stream itself
        waitsForServer = !stream && delayMs != C.TIME_UNSET && (meansToPlay || tries <= PAUSED_WAIT_TRIES) && shouldWait(error)
        val waitNoted = waitsForServer && tries % NOTED_EVERY_TRIES == DEFAULT_MIN_LOADABLE_RETRY_COUNT + 1
        if (stream || delayMs == C.TIME_UNSET || waitNoted) {
            // The code and the status only: an exception's message can hold the address, and release builds rename classes
            val name = (error as? DataSourceException)?.let { PlaybackException.getErrorCodeName(it.reason) } ?: error.javaClass.simpleName
            val status = error.httpStatus()?.let { " http=$it" } ?: ""
            val verdict =
                when {
                    delayMs == C.TIME_UNSET -> "fail"
                    waitsForServer -> "wait for the server"
                    else -> "retry in ${delayMs}ms"
                }
            NitroPlayerLogger.note("load error: stream=$stream error=$name$status bytes=${load.bytesLoaded} try=$tries verdict=$verdict")
        }
        return delayMs
    }

    /** ExoPlayer fails the song once it runs out of audio after more tries than this. It asks right after the failure above. */
    override fun getMinimumLoadableRetryCount(dataType: Int): Int = if (waitsForServer) Int.MAX_VALUE else super.getMinimumLoadableRetryCount(dataType)

    private fun shouldWait(error: Throwable): Boolean {
        if (phoneSongIsNext) return false
        // The song itself can be why the server failed, until the songs before it failed too
        if (error.httpStatus() == HTTP_SERVER_ERROR) return serverErrorsInARow >= MAX_CONSECUTIVE_SOURCE_ERRORS - 1
        // With no network the app hears at once and can play a saved song, and the player retries when it's back
        return error.isServerAway() && (error.httpStatus() != null || context.isNetworkValidated())
    }
}

private const val HTTP_SERVER_ERROR = 500
private const val HTTP_REQUEST_TIMEOUT = 408
private const val HTTP_TOO_MANY_REQUESTS = 429

/** The status the server answered with, when that's what failed. */
@androidx.annotation.OptIn(UnstableApi::class)
internal fun Throwable?.httpStatus(): Int? = (this as? HttpDataSource.InvalidResponseCodeException)?.responseCode

/** The server can't be reached, or says to come back later: any song would fail the same way. */
@androidx.annotation.OptIn(UnstableApi::class)
internal fun Throwable?.isServerAway(): Boolean {
    val status = httpStatus()
    if (status != null) return status == HTTP_REQUEST_TIMEOUT || status == HTTP_TOO_MANY_REQUESTS || status > HTTP_SERVER_ERROR
    return this is HttpDataSource.HttpDataSourceException && reason.isConnectivityErrorCode()
}

internal fun Int.isConnectivityErrorCode(): Boolean =
    this == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
        this == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT

/**
 * Whether the songs a failing queue skips to include one on the phone. A paused player keeps its place instead.
 */
internal fun Player.movesOnToPhoneSong(): Boolean {
    if (!playWhenReady) return false
    val last = minOf(currentMediaItemIndex + MAX_CONSECUTIVE_SOURCE_ERRORS - 1, mediaItemCount - 1)
    return (currentMediaItemIndex + 1..last).any { index ->
        val uri = getMediaItemAt(index).localConfiguration?.uri?.toString().orEmpty()
        uri.startsWith("/") || uri.startsWith("file:")
    }
}
