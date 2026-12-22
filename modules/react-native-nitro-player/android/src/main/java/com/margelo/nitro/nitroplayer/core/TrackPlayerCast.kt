@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import android.app.Activity
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import com.margelo.nitro.nitroplayer.CastState
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.media.NitroCastConfig
import com.margelo.nitro.nitroplayer.media.NitroPlayerPlaybackService

/**
 * Google Cast backend integration for [TrackPlayerCore].
 *
 * Casting is modelled as a *backend swap*: the active Media3 [Player] wrapped by
 * [ExoPlayerCore] is switched from the local `ExoPlayer` to the `CastPlayer` (and
 * back) while keeping all queue state, listeners and the [androidx.media3.session.MediaSession]
 * pointed at whichever player is active. Because both implement [Player], the rest
 * of the core is unaware of which backend is playing.
 *
 * All functions here run on the player (main) looper.
 */

// ── Backend switching ──────────────────────────────────────────────────────
// The queue is rebuilt for the target backend (not item-copied): cast needs remote URLs, local prefers download paths.

internal fun TrackPlayerCore.switchToCastPlayer() {
    val controller = castSessionController ?: return
    if (!isExoInitialized) return
    val local = exo.player
    if (local === controller.castPlayer) return

    // Capture context BEFORE swapping — the queue helpers read `exo`, and the cast timeline is still empty.
    val currentId = local.currentMediaItem?.mediaId?.let { extractTrackId(it) }
    val currentTrack = getCurrentTrack() ?: currentTracks.getOrNull(currentTrackIndex)
    val upcoming = buildUpcomingQueueTracks(currentId)
    // Counted from the track's start: a converted stream restarted partway is behind by where it restarted
    val positionMs = trackPositionMs().coerceAtLeast(0L)
    // A live stream's position is just time listened, so there is nothing at that offset to resume.
    // An item that hasn't loaded yet (placeholder window) keeps its position.
    val canResumePosition = !isLiveStream(local)
    val wasPlaying = local.playWhenReady
    val repeat = local.repeatMode

    playerListener?.let { local.removeListener(it) }
    local.playWhenReady = false // silence local output — audio now comes from the device

    dropStreamSeek("cast")
    isCastingField = true // before building items so makeMediaItem picks remote URLs
    lastNotedCastItem = null
    sleepMarkUid = null
    staleSleepMarks.clear()
    castSkipPlaysOnUntilMs = 0L
    streamOffsetsMs.clear()
    NitroPlayerLogger.note("cast hand-off to the receiver: id=${currentTrack?.id} at=${NitroPlayerLogger.formatSeconds(positionMs)}s resumes=$canResumePosition playing=$wasPlaying")
    // Each session asks for fresh Cast URLs; resume where local playback was once the current one arrives.
    castUrls.clear()
    castUrlRequestedAt.clear()
    castResume = null
    castPendingList = null
    clearCastLoadInFlight()
    castLoadRetried = false
    castItemsByUid.clear()
    exo = ExoPlayerCore(controller.castPlayer, castItemsByUid)
    playerListener?.let { controller.castPlayer.addListener(it) }
    setMediaSessionPlayer(controller.castPlayer)

    val castList = ArrayList<TrackItem>()
    currentTrack?.let { castList.add(it) }
    castList.addAll(upcoming)
    val playable = castableUpcoming(castList)

    if (playable.isNotEmpty()) {
        controller.onCastLoadStarting()
        lastCastWaitTrackId = null
        val items = playable.map { makeMediaItem(it, mediaIdFor(it)) }
        // Resume mid-track only when the receiver starts on the locally playing track.
        val resumeFromCurrent = canResumePosition && currentTrack != null && playable.first().id == currentTrack.id
        // Set right before the load: the cast load reads both, and a play sent while the receiver has no
        // media yet is dropped. Not earlier, so reattaching to a playing receiver with nothing to load leaves it alone.
        controller.castPlayer.repeatMode = repeat
        controller.castPlayer.playWhenReady = wasPlaying
        markCastLoadInFlight(CastQueueChange.LOAD, items)
        controller.castPlayer.setMediaItems(items, 0, if (resumeFromCurrent) positionMs else 0L)
        controller.castPlayer.prepare()
    } else {
        // Nothing castable yet (lazy queue or Cast URLs pending) — request URLs; updateTracks / setCastUrls will load,
        // playing if the handed-off track was. A receiver that already has media (a reattach) keeps it and loads
        // nothing, so nothing waits then.
        pendingCastAutoplay = currentTrack?.takeIf { controller.castPlayer.mediaItemCount == 0 }?.let { it.id to wasPlaying }
        // Remember what was playing so it resumes there once its Cast URL arrives.
        if (suppliesCastUrls && castList.isNotEmpty()) {
            castPendingList = castList
            castResume = currentTrack?.takeIf { canResumePosition }?.let { it.id to positionMs }
        }
        checkUpcomingTracksForUrls(lookaheadCount)
    }

    applySleepTimer()
    notifyCastStateChange(CastState.CONNECTED, controller.currentDeviceName())
}

internal fun TrackPlayerCore.switchToLocalPlayer() {
    val controller = castSessionController ?: return
    if (!isExoInitialized) return
    val cast = exo.player
    if (cast === controller.localPlayer) return

    // Capture context before swapping (the cast timeline empties once the session ends).
    val currentId = exo.currentMediaItem?.mediaId?.let { extractTrackId(it) }
    val currentTrack = getCurrentTrack() ?: currentTracks.getOrNull(currentTrackIndex)
    val upcoming = buildUpcomingQueueTracks(currentId)
    // A live stream's receiver position is just time listened; start it at its default position (the live edge)
    // on the phone. The receiver reports live streams as buffered with no duration, so that counts as live here.
    val positionMs = if (isLiveStream(cast) || hasUnknownDuration(cast)) C.TIME_UNSET else cast.currentPosition.coerceAtLeast(0L)
    val repeat = cast.repeatMode

    playerListener?.let { cast.removeListener(it) }
    cast.playWhenReady = false

    isCastingField = false // before building items so makeMediaItem restores download paths
    streamOffsetsMs.clear()
    // A converted stream can't be opened partway and sought: it is asked for from the receiver's position instead
    val streamed = currentTrack != null && positionMs != C.TIME_UNSET && startStreamAt(currentTrack, positionMs)
    NitroPlayerLogger.note("cast hand-off to the phone: id=${currentTrack?.id} at=${if (positionMs == C.TIME_UNSET) "live" else NitroPlayerLogger.formatSeconds(positionMs) + "s"} stream=$streamed")
    lastCastWaitTrackId = null
    pendingCastAutoplay = null
    castUrls.clear()
    castUrlRequestedAt.clear()
    castResume = null
    castPendingList = null
    clearCastLoadInFlight()
    castItemsByUid.clear()
    playerHandler.removeCallbacks(castUrlRetryRunnable)
    exo = ExoPlayerCore(controller.localPlayer)
    playerListener?.let { controller.localPlayer.addListener(it) }
    setMediaSessionPlayer(controller.localSessionPlayer)

    val localList = ArrayList<TrackItem>()
    currentTrack?.let { localList.add(it) }
    localList.addAll(upcoming)

    if (localList.isNotEmpty()) {
        val items = localList.map { makeMediaItem(it, mediaIdFor(it)) }
        controller.localPlayer.setMediaItems(items, 0, if (streamed) 0L else positionMs)
        controller.localPlayer.repeatMode = repeat
        // Paused: the session may have ended because the phone left the network or the TV went off
        controller.localPlayer.playWhenReady = false
        controller.localPlayer.prepare()
    }

    applySleepTimer()
    notifyCastStateChange(controller.getCastState(), controller.currentDeviceName())
}

/** The current item's loaded window, or null while there is none or it is still a placeholder. */
private fun loadedWindow(player: Player): Timeline.Window? {
    val timeline = player.currentTimeline
    if (timeline.isEmpty) return null
    return timeline.getWindow(player.currentMediaItemIndex, Timeline.Window()).takeUnless { it.isPlaceholder }
}

// A transcode without a length header reads as live (or, on the receiver, reports no duration); the app-supplied duration says it's finite
private fun hasAppDuration(player: Player): Boolean = (player.currentMediaItem?.mediaMetadata?.durationMs ?: 0L) > 0

/** A live stream: its position is time listened, which can't be carried to another player. */
private fun isLiveStream(player: Player): Boolean = loadedWindow(player)?.isLive == true && !hasAppDuration(player)

private fun hasUnknownDuration(player: Player): Boolean = loadedWindow(player)?.durationMs == C.TIME_UNSET && !hasAppDuration(player)

/**
 * Applies the play state of a connect that had nothing castable yet, just before a deferred cast load.
 * Only a load that starts on the handed-off track carries it; any other load is the user's own.
 */
internal fun TrackPlayerCore.applyPendingCastAutoplay(firstTrackId: String) {
    val (trackId, autoplay) = pendingCastAutoplay ?: return
    pendingCastAutoplay = null
    if (trackId == firstTrackId) exo.playWhenReady = autoplay
}

// ── App-supplied Cast URLs ────────────────────────────────────────────────

/** Apply app-supplied Cast URLs: load the receiver if it was waiting, else resync the items after the current one. */
internal fun TrackPlayerCore.setCastUrlsOnQueue(urls: Map<String, String>) {
    // URLs belong to a session; a late answer after disconnecting must not leak into the next one
    if (!isCastingField || !isExoInitialized) return
    val supplied = urls.filterValues { it.isNotEmpty() }
    if (supplied.isEmpty()) return
    castUrls.putAll(supplied)
    supplied.keys.forEach { castUrlRequestedAt.remove(it) }
    // A queue change is on its way to the receiver; its report applies these URLs
    if (castLoadInFlight) {
        castRebuildDeferred = true
        return
    }

    if (exo.mediaItemCount > 0) {
        // Upcoming items whose URL changed are replaced; the playing one keeps its URL.
        rebuildQueueFromCurrentPosition()
        return
    }

    // The receiver started empty: load what was playing at connect, temporary tracks included
    val pending = castPendingList
    if (pending != null) {
        val playable = castableUpcoming(pending)
        if (playable.isEmpty()) return
        castPendingList = null
        lastCastWaitTrackId = null
        playerHandler.removeCallbacks(castUrlRetryRunnable)
        val resume = castResume?.takeIf { it.first == playable.first().id }?.second ?: 0L
        castResume = null
        val controller = castSessionController ?: return
        // The receiver hasn't reported the queue yet; the first item transition re-checks the URLs it needs
        val items = playable.map { makeMediaItem(it, mediaIdFor(it)) }
        // The deferred hand-off load: it carries the play state the phone had at connect
        applyPendingCastAutoplay(playable.first().id)
        controller.onCastLoadStarting()
        markCastLoadInFlight(CastQueueChange.LOAD, items)
        controller.castPlayer.setMediaItems(items, 0, resume)
        controller.castPlayer.prepare()
        return
    }

    if (currentTracks.getOrNull(currentTrackIndex) == null) return
    rebuildQueueAndPlayFromIndex(currentTrackIndex)
}

private const val CAST_LOAD_TIMEOUT_MS = 15_000L

/** An edit loads no song, so the receiver reports it within a round trip. */
private const val CAST_EDIT_TIMEOUT_MS = 5_000L

/** A queue change sent to the receiver: a whole new queue, an emptied one, or items inserted or removed after the current one. */
internal enum class CastQueueChange { LOAD, CLEAR, EDIT }

private fun Timeline.periodUids(): Set<Any> = (0 until periodCount).mapTo(HashSet()) { getUidOfPeriod(it) }

/**
 * Marks a load or clear about to be sent to the receiver. media3's cast player only sends it: the local timeline
 * stays as it was until the receiver reports, so until then URL answers, edits and new targets only accumulate.
 * The receiver gives every item it loads a new id, so a load's report is the first transition onto an unknown id.
 */
internal fun TrackPlayerCore.markCastLoadInFlight(
    change: CastQueueChange,
    items: List<MediaItem> = emptyList(),
) {
    if (!suppliesCastUrls) return
    castSentItems = items
    armCastChange(change, if (change == CastQueueChange.LOAD) " items=${items.size}" else "")
}

/** Marks an edit about to be sent: reported once [removedUids] are gone and the [inserted] items have new ids. */
internal fun TrackPlayerCore.markCastEditInFlight(
    removedUids: Set<Any>,
    inserted: List<MediaItem>,
) {
    if (!suppliesCastUrls) return
    castEditRemovedUids = removedUids
    castEditInsertCount = inserted.size
    castSentItems = inserted
    armCastChange(CastQueueChange.EDIT, " removes=${removedUids.size} inserts=${inserted.size}")
}

private fun TrackPlayerCore.armCastChange(
    change: CastQueueChange,
    detail: String,
) {
    NitroPlayerLogger.note("cast queue change sent: change=$change replacing=$castLoadInFlight$detail")
    castLoadInFlight = true
    castLoadChange = change
    castLoadStaleUids = exo.player.currentTimeline.periodUids()
    playerHandler.removeCallbacks(castLoadTimeoutRunnable)
    playerHandler.postDelayed(castLoadTimeoutRunnable, if (change == CastQueueChange.EDIT) CAST_EDIT_TIMEOUT_MS else CAST_LOAD_TIMEOUT_MS)
}

/**
 * Learns the song each new receiver item holds from the change in flight: the receiver gives the items it adds new
 * ids, in the order they were sent. Called as the change is reported (a load's in the transition listener, an
 * edit's in [onCastTimelineEvents]), before anything reads the queue.
 */
internal fun TrackPlayerCore.learnCastItems() {
    if (!isCastingField || !castLoadInFlight) return
    val timeline = exo.player.currentTimeline
    val uids = (0 until timeline.periodCount).map { timeline.getUidOfPeriod(it) }
    castItemsByUid.keys.retainAll(uids.toSet())
    val added = uids.filter { it !in castLoadStaleUids }
    if (added.isEmpty() && castSentItems.isEmpty()) return
    if (added.size != castSentItems.size) {
        NitroPlayerLogger.note("cast queue items not learned: change=$castLoadChange sent=${castSentItems.size} new=${added.size}")
        return
    }
    added.forEachIndexed { i, uid -> castItemsByUid[uid] = castSentItems[i] }
}

internal fun TrackPlayerCore.clearCastLoadInFlight() {
    castLoadInFlight = false
    castSentItems = emptyList()
    castLoadStaleUids = emptySet()
    castRebuildDeferred = false
    castReloadDeferred = false
    castEditRemovedUids = emptySet()
    castEditInsertCount = 0
    playerHandler.removeCallbacks(castLoadTimeoutRunnable)
}

/** While a queue change is in flight, a new target waits for its report instead of going out on a stale timeline. */
internal fun TrackPlayerCore.deferCastReload(): Boolean {
    if (!castLoadInFlight) return false
    castReloadDeferred = true
    return true
}

/** The receiver is empty, waiting on a picked track's app-supplied Cast URL. */
internal fun TrackPlayerCore.isCastWaitingOnUrl(): Boolean =
    isCastingField && suppliesCastUrls && lastCastWaitTrackId != null && isExoInitialized && exo.mediaItemCount == 0 && currentTracks.isNotEmpty()

/** A load or clear in flight, which replaces the whole receiver queue. */
internal fun TrackPlayerCore.castQueueReplaceInFlight(): Boolean = isCastingField && castLoadInFlight && castLoadChange != CastQueueChange.EDIT

/** Whether a transition to [mediaItem] is the receiver reporting the load or clear in flight (not a move on the queue it replaces). */
internal fun TrackPlayerCore.isCastLoadReport(mediaItem: MediaItem?): Boolean {
    if (castLoadChange == CastQueueChange.CLEAR) return mediaItem == null
    val timeline = exo.player.currentTimeline
    if (mediaItem == null || timeline.isEmpty) return false
    return timeline.getUidOfPeriod(exo.player.currentPeriodIndex) !in castLoadStaleUids
}

/** The receiver reported an in-flight change: send a target picked meanwhile, else apply what arrived, once. */
private fun TrackPlayerCore.finishCastChange(receiverEmpty: Boolean) {
    val change = castLoadChange
    val reload = castReloadDeferred
    val rebuild = castRebuildDeferred
    NitroPlayerLogger.note("cast queue change reported: change=$change empty=$receiverEmpty reload=$reload rebuild=$rebuild")
    clearCastLoadInFlight()
    if (!receiverEmpty) castLoadRetried = false
    when {
        reload && currentTracks.isNotEmpty() -> rebuildQueueAndPlayFromIndex(currentTrackIndex.coerceIn(0, currentTracks.size - 1))
        // A load's report also tops the queue up (the listener skips its own top-up for it)
        change == CastQueueChange.LOAD -> rebuildQueueFromCurrentPosition()
        change == CastQueueChange.EDIT -> if (rebuild) rebuildQueueFromCurrentPosition()
        // Cleared while waiting on a track's URL: load it if the URL arrived meanwhile
        lastCastWaitTrackId != null && currentTracks.isNotEmpty() ->
            rebuildQueueAndPlayFromIndex(currentTrackIndex.coerceIn(0, currentTracks.size - 1))
    }
}

/** The receiver reported the load or clear in flight (see [isCastLoadReport]). */
internal fun TrackPlayerCore.finishCastLoad(receiverEmpty: Boolean) = finishCastChange(receiverEmpty)

/** After a batch of player events: an in-flight edit is reported once its removals are gone and its inserts are there. */
internal fun TrackPlayerCore.onCastTimelineEvents() {
    if (!isCastingField || !castLoadInFlight || castLoadChange != CastQueueChange.EDIT) return
    val uids = exo.player.currentTimeline.periodUids()
    if (uids.any { it in castEditRemovedUids }) return
    if (uids.count { it !in castLoadStaleUids } < castEditInsertCount) return
    learnCastItems()
    finishCastChange(receiverEmpty = uids.isEmpty())
}

/** No report after the timeout (e.g. a rejected LOAD sends none): send the current target once more. */
internal fun TrackPlayerCore.onCastLoadTimeout() {
    if (!castLoadInFlight) return
    val change = castLoadChange
    val reload = castReloadDeferred
    val rebuild = castRebuildDeferred
    NitroPlayerLogger.note("cast load not reported in time: change=$change reload=$reload retried=$castLoadRetried")
    // Whatever part of an edit the receiver applied, its inserts can still be named
    if (change == CastQueueChange.EDIT) learnCastItems()
    clearCastLoadInFlight()
    if (!isCastingField || !isExoInitialized || currentTracks.isEmpty()) return
    val target = currentTrackIndex.coerceIn(0, currentTracks.size - 1)
    when {
        reload -> rebuildQueueAndPlayFromIndex(target)
        // Insert or remove only: the rebuild compares against what the receiver holds now and sends what it lacks
        // (once, unless something else asked for it, so a receiver that never reports isn't asked forever)
        change == CastQueueChange.EDIT ->
            if (rebuild || !castLoadRetried) {
                castLoadRetried = true
                rebuildQueueFromCurrentPosition()
            }
        !castLoadRetried -> {
            castLoadRetried = true
            rebuildQueueAndPlayFromIndex(target)
        }
    }
}

/** Keeps the connect-time Cast queue in step with a playlist edit made while its URLs are still pending. */
internal fun TrackPlayerCore.refreshCastPendingList() {
    val head = castPendingList?.firstOrNull() ?: return
    val isTemp = currentTemporaryType != TrackPlayerCore.TemporaryType.NONE
    val removed =
        if (isTemp) (playNextStack + upNextQueue).none { it.id == head.id } else currentTracks.none { it.id == head.id }
    if (removed && !isTemp) {
        castPendingList = null
        castResume = null
        // Like a removed playing track: move on to the one that took its place
        if (currentTracks.isNotEmpty()) playFromIndexInternal(minOf(currentTrackIndex + 1, currentTracks.size - 1))
        return
    }
    if (removed) {
        // A removed temporary track: wait on what follows it instead
        castResume = null
        castPendingList = buildUpcomingQueueTracks(head.id).takeIf { it.isNotEmpty() }
        return
    }
    castPendingList = listOf(head) + buildUpcomingQueueTracks(head.id)
}

// ── Song changes, for the player log ───────────────────────────────────────
// The receiver moves on by itself, and the app shows a song only once the core passes the move on. These
// lines tell a move the receiver made apart from one the app heard about. Ids only, never a URL.

/** What the receiver plays, once each time it changes. */
internal fun TrackPlayerCore.noteCastItem() {
    if (!isCastingField || !isExoInitialized) return
    val mediaId = exo.currentMediaItem?.mediaId
    val index = exo.currentMediaItemIndex
    val noted = "$mediaId@$index"
    if (noted == lastNotedCastItem) return
    lastNotedCastItem = noted
    NitroPlayerLogger.note(
        "cast receiver on: media=${mediaId?.ifEmpty { "(empty)" } ?: "none"} index=$index of=${exo.mediaItemCount} queue index=$currentTrackIndex",
    )
}

/** A move the receiver reported that the app isn't told about, and why. */
internal fun TrackPlayerCore.noteCastChangeKept(
    mediaItem: MediaItem?,
    reason: Int,
    why: String,
) {
    if (!isCastingField) return
    NitroPlayerLogger.note(
        "cast song change not passed on: media=${mediaItem?.mediaId?.ifEmpty { "(empty)" } ?: "none"} reason=${transitionName(reason)} why=$why",
    )
}

internal fun TrackPlayerCore.noteCastChangePassedOn(
    track: TrackItem,
    reason: Int,
) {
    if (!isCastingField) return
    NitroPlayerLogger.note("cast song change passed on: id=${track.id} reason=${transitionName(reason)} queue index=$currentTrackIndex")
}

private fun transitionName(reason: Int): String =
    when (reason) {
        Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT -> "repeat"
        Player.MEDIA_ITEM_TRANSITION_REASON_AUTO -> "auto"
        Player.MEDIA_ITEM_TRANSITION_REASON_SEEK -> "seek"
        Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED -> "playlist"
        else -> reason.toString()
    }

private fun TrackPlayerCore.setMediaSessionPlayer(target: Player) {
    try {
        castSessionController?.let { it.mediaSession.player = target }
    } catch (e: Exception) {
        NitroPlayerLogger.log("TrackPlayerCast") { "setPlayer on MediaSession failed: ${e.message}" }
    }
}

// ── Notifications ──────────────────────────────────────────────────────────

internal fun TrackPlayerCore.notifyCastStateChange(
    state: CastState,
    deviceName: String?,
) {
    onCastStateChangeListeners.forEach { it(state, deviceName) }
}

// ── Public accessors (used by HybridCast) ──────────────────────────────────

internal fun TrackPlayerCore.isCasting(): Boolean = isCastingField

internal fun TrackPlayerCore.getCastState(): CastState =
    if (isCastingField) {
        CastState.CONNECTED
    } else {
        castSessionController?.getCastState() ?: CastState.NO_DEVICES_AVAILABLE
    }

internal fun TrackPlayerCore.getCastDeviceName(): String? = castSessionController?.currentDeviceName()

internal fun TrackPlayerCore.endCastSession() {
    castSessionController?.endCurrentSession()
}

internal fun TrackPlayerCore.showCastPicker(activity: Activity) {
    val controller = castSessionController
    if (controller == null) {
        NitroPlayerLogger.log("TrackPlayerCast") { "showCastPicker ignored — Cast unavailable" }
        return
    }
    controller.showCastPicker(activity)
}

/** Starts Cast, so Google's SDK never runs in an app that doesn't call this. */
internal suspend fun TrackPlayerCore.configureCast(receiverApplicationId: String?) {
    if (receiverApplicationId != null) {
        NitroCastConfig.receiverApplicationId = receiverApplicationId
        if (castSessionController != null) {
            NitroPlayerLogger.log("TrackPlayerCast") {
                "configureCast called after CastContext init — receiver ID takes effect on next app launch"
            }
        }
    }
    withPlayerContext {
        val controller = NitroPlayerPlaybackService.startCast()
        if (controller != null && controller !== castSessionController) {
            castSessionController = controller
            controller.attachCore(this)
        }
    }
}
