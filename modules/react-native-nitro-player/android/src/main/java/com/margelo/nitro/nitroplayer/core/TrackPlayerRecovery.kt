@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.StuckPlayerException
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.TrackPlayerState
import com.margelo.nitro.nitroplayer.media.StaleHeadException

// Lost network waits for connectivity and retries the same item; bad sources skip, capped so an unplayable queue stops.
// A server that's away never gets here until LoadErrorPolicy has waited for it.

internal const val MAX_CONSECUTIVE_SOURCE_ERRORS = 3

internal fun TrackPlayerCore.handlePlayerError(error: PlaybackException) {
    NitroPlayerLogger.log("TrackPlayer") { "Player error: ${error.errorCodeName} - ${error.message}" }
    // The song plays on from the server alone, which HeadDataSource now reads it from
    if (error.cause is StaleHeadException) {
        prepareAgain("head out of date")
        return
    }
    // Still waiting for its URL: updateTracks re-prepares it, skipping would cascade through the window
    val current = getCurrentTrack()
    if (current?.url?.isEmpty() == true) {
        NitroPlayerLogger.note("player error while waiting for an address, asking again: code=${error.errorCodeName} id=${current?.id}")
        checkUpcomingTracksForUrls(lookaheadCount, force = true)
        return
    }
    val stream = currentPlaysStream()
    val status = error.cause.httpStatus()?.let { " http=$it" } ?: ""
    NitroPlayerLogger.note("player error, STOPPED/ERROR to the app: code=${error.errorCodeName}$status id=${current?.id} at=${NitroPlayerLogger.formatSeconds(trackPositionMs())}s stream=$stream")
    lastEmittedPlaybackState = TrackPlayerState.STOPPED
    notifyPlaybackStateChange(TrackPlayerState.STOPPED, Reason.ERROR)
    // The app retries a converted stream itself, or moves on with a word on why. Before the wait for the network
    // below: it was just told, and a retry from here too would ask for the stream twice.
    if (stream) return
    // A file that's gone, as when the system clears the cache folder for room, isn't skipped: the app puts the
    // track's stream in its place, or offline moves on to a track that's on the phone. Skipped here, a queue of them
    // would stop after three.
    if (error.errorCode == PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND) {
        NitroPlayerLogger.note("file gone, left to the app: id=${current?.id}")
        return
    }
    if (error.errorCode.isConnectivityErrorCode() && !isNetworkValidated()) {
        NitroPlayerLogger.note("no network, waiting for it to retry: id=${current?.id}")
        awaitNetworkThenRetry()
        return
    }
    // The app has another source to try for this track, and moves on itself when it has none
    if (current?.failsToApp() == true) {
        NitroPlayerLogger.note("source error, left to the app: id=${current.id}")
        return
    }
    // Waited for as long as the player waits (see LoadErrorPolicy). The next song would only wait as long again, so the
    // queue stops on this one. An error takes the play button off a car's screen, so the song is left paused instead:
    // it loads if the server comes back soon, and play waits for it again.
    if (error.gaveUpOnServer() && !exo.player.movesOnToPhoneSong()) {
        NitroPlayerLogger.note("server away too long, stopping: id=${current?.id} playing=${exo.playWhenReady}")
        val playing = exo.playWhenReady
        if (playing) pauseOnQueue()
        // Only preparing clears the error
        exo.prepare()
        if (!playing) exo.player.stop()
        return
    }
    consecutiveSourceErrors++
    if (consecutiveSourceErrors >= MAX_CONSECUTIVE_SOURCE_ERRORS) {
        NitroPlayerLogger.note("source errors in a row, giving up: count=$consecutiveSourceErrors")
        return
    }
    // A source error leaves ExoPlayer in IDLE; skip the dead item and re-prepare so the rest of the queue keeps playing
    if (!exo.hasNextMediaItem()) rebuildQueueFromCurrentPosition()
    if (exo.hasNextMediaItem()) {
        NitroPlayerLogger.note("source error, skipping to the next item: count=$consecutiveSourceErrors")
        exo.seekToNext()
        exo.prepare()
    }
}

/** The app marks a track it finds another source for with `extraPayload.pocketFailsToApp`. */
private fun TrackItem.failsToApp(): Boolean =
    try {
        extraPayload?.toHashMap()?.get("pocketFailsToApp") == true
    } catch (_: Exception) {
        false
    }

/** Called when playback actually starts, so earlier failures stop counting against the queue. */
internal fun TrackPlayerCore.onPlaybackHealthy() {
    consecutiveSourceErrors = 0
}

/** ExoPlayer ends a wait of 10 minutes with an error of its own. */
private fun PlaybackException.gaveUpOnServer(): Boolean =
    cause.isServerAway() || (cause as? StuckPlayerException)?.stuckType == StuckPlayerException.STUCK_BUFFERING_NO_PROGRESS

private fun TrackPlayerCore.connectivity(): ConnectivityManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

internal fun TrackPlayerCore.isNetworkValidated(): Boolean = context.isNetworkValidated()

internal fun Context.isNetworkValidated(): Boolean {
    val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val capabilities = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
    return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
}

/** Retries once the network is back; [afterLoss] first waits for it to drop, for work started while it was up. */
internal fun TrackPlayerCore.awaitNetworkThenRetry(afterLoss: Boolean = false) {
    if (networkRetryCallback != null) return
    val callback =
        object : ConnectivityManager.NetworkCallback() {
            private var lost = !afterLoss
            private var seen: Network? = null

            override fun onLost(network: Network) {
                lost = true
            }

            override fun onCapabilitiesChanged(
                network: Network,
                capabilities: NetworkCapabilities,
            ) {
                // Switching networks (Wi-Fi to mobile) breaks requests in flight just like a drop
                if (seen != null && seen != network) lost = true
                seen = network
                if (!capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
                    lost = true
                } else if (lost) {
                    enqueue { retryAfterNetwork(this) }
                }
            }
        }
    networkRetryCallback = callback
    connectivity().registerDefaultNetworkCallback(callback)
}

private fun TrackPlayerCore.retryAfterNetwork(callback: ConnectivityManager.NetworkCallback) {
    if (networkRetryCallback !== callback) return
    networkRetryCallback = null
    try {
        connectivity().unregisterNetworkCallback(callback)
    } catch (_: IllegalArgumentException) {
    }
    // URLs the app could not fetch offline are asked for again; a failed item is retried only if nothing replaced it
    checkUpcomingTracksForUrls(lookaheadCount, force = true)
    // A converted stream can't seek, so it comes back from where it stopped
    if (exo.playbackState == Player.STATE_IDLE && exo.player.playerError != null) prepareAgain("network back")
}
