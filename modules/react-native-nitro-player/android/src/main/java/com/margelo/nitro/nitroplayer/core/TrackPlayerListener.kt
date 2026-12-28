@file:Suppress("ktlint:standard:max-line-length")

package com.margelo.nitro.nitroplayer.core

import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Metadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.metadata.icy.IcyInfo
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.RepeatMode
import com.margelo.nitro.nitroplayer.TimedMetadata
import com.margelo.nitro.nitroplayer.TrackPlayerState
import com.margelo.nitro.nitroplayer.equalizer.EqualizerCore
import com.margelo.nitro.nitroplayer.media.NitroPlayerMediaBrowserService

/**
 * ExoPlayer event listener — translates low-level ExoPlayer callbacks into
 * TrackPlayerCore state mutations and JS-facing listener notifications.
 * All callbacks fire on the main looper (ExoPlayer uses the default application looper).
 */
internal class TrackPlayerEventListener(
    private val core: TrackPlayerCore,
) : Player.Listener {
    override fun onMediaItemTransition(
        reportedItem: MediaItem?,
        reason: Int,
    ) {
        with(core) {
            // A load's report brings the receiver's new items: name them before anything reads the queue
            if (castQueueReplaceInFlight() && isCastLoadReport(reportedItem)) learnCastItems()
            // media3 may not know the song on a receiver item; the engine does once the receiver reported it
            val mediaItem = if (isCastingField && reportedItem != null) exo.currentMediaItem ?: reportedItem else reportedItem
            // A converted stream swapped for one that starts elsewhere is the same track carrying on
            if (mediaItem != null && reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && isStreamSwapReport(mediaItem)) {
                previousMediaItem = mediaItem
                updatePauseAtStreamEnd()
                return
            }
            // TRACK repeat: REPEAT_MODE_ONE fires this every loop — not a real track change
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) {
                // A seek asked for just before the loop belongs to the play that ended
                dropStreamSeek("repeat")
                // A stream restarted partway would loop from there, not from the track's start
                if (streamOffsetMs(mediaItem) > 0) restartStreamAt(0, "repeat")
                updatePauseAtStreamEnd()
                return
            }
            if (mediaItem?.mediaId != previousMediaItem?.mediaId) {
                EqualizerCore.getInstance(context).boostTrack(mediaItem?.mediaId?.let { extractTrackId(it) })
            }
            // Another track's stream offset no longer applies
            val currentTrackId = mediaItem?.mediaId?.let { extractTrackId(it) }
            streamOffsetsMs.keys.retainAll { it == currentTrackId }
            endStreamSwap()
            // The same item again is the playing track with new details, which a waiting seek outlives
            if (pendingStreamSeek?.first != mediaItem?.mediaId) dropStreamSeek("track change")
            streamCutRestarts = 0
            exo.holdLazyCurrent()
            // While a new receiver queue is on its way, a move on the queue it replaces (an auto-advance, or a
            // skip the receiver applied first) is ignored: the track picked meanwhile stays current
            val castReport = castQueueReplaceInFlight()
            if (castReport && !isCastLoadReport(mediaItem)) {
                noteCastChangeKept(mediaItem, reason, "a new queue is on its way")
                return
            }
            if (isCastingField && castLoadInFlight && castReloadDeferred) {
                noteCastChangeKept(mediaItem, reason, "a newer pick waits on the queue change in flight")
                // A newer target waits on the change in flight, so whatever plays now is already superseded:
                // its report sends that target (an edit's report arrives through onEvents)
                if (castReport) finishCastLoad(receiverEmpty = mediaItem == null)
                return
            }

            // Remove the track that just finished/was skipped from temp lists
            if ((
                    reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO ||
                        reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK
                ) &&
                previousMediaItem != null
            ) {
                previousMediaItem?.mediaId?.let { mediaId ->
                    val trackId = extractTrackId(mediaId)
                    val pnIdx = playNextStack.indexOfFirst { it.id == trackId }
                    if (pnIdx >= 0) {
                        playNextStack.removeAt(pnIdx)
                    } else {
                        val unIdx = upNextQueue.indexOfFirst { it.id == trackId }
                        if (unIdx >= 0) upNextQueue.removeAt(unIdx)
                    }
                }
            }

            // The receiver moved on from the song a sleep timer stops after, or ran out of songs with it
            val sleeps = isCastingField && !castReport && (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || mediaItem == null) && sleepsAtEndOf(previousMediaItem)
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK) noteSkipOntoCastSleepMark()

            // Track new current item as "previous" for the next transition
            previousMediaItem = mediaItem

            // Re-determine temporary type for the new current item
            currentTemporaryType = determineCurrentTemporaryType()
            forgetStreamFlag()
            // Whether the current track is a stream depends on its temporary type
            updatePauseAtStreamEnd()

            // Update currentTrackIndex when landing on an original playlist track
            val previousTrackIndex = currentTrackIndex
            if (currentTemporaryType == TrackPlayerCore.TemporaryType.NONE && mediaItem != null) {
                val trackId = extractTrackId(mediaItem.mediaId)
                // Moving through the timeline lands on the next occurrence of a repeated track, not its first
                val advancing = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK
                val newIdx = currentTrackIndexOf(trackId, if (advancing) currentTrackIndex + 1 else currentTrackIndex)
                if (newIdx >= 0 && newIdx != currentTrackIndex) currentTrackIndex = newIdx
            }
            // A transient play-out ends here: restore the user's repeat mode.
            core.applyBackendRepeatMode()

            val wrappedToStart = currentRepeatMode == RepeatMode.PLAYLIST &&
                currentTrackIndex == 0 && previousTrackIndex == currentTracks.size - 1

            if (castReport) {
                // The receiver reported the new queue: apply what arrived meanwhile, once (instead of the
                // top-up below, which would send the same change again)
                finishCastLoad(receiverEmpty = mediaItem == null)
            } else if (mediaItem != null &&
                exo.mediaItemCount - exo.currentMediaItemIndex - 1 < QUEUE_WINDOW_SIZE
            ) {
                // Top up the windowed timeline — the item we just left freed a slot.
                // Only when it is actually short: rebuildQueueFromCurrentPosition can fall
                // into the substitute-jump path (setMediaItems), which re-enters this very
                // callback. The length check makes any such re-entry a no-op and terminate.
                rebuildQueueFromCurrentPosition()
            }

            if (sleeps) endSleepTimer(pausing = true)

            val track = getCurrentTrack()
            if (track == null) {
                noteCastChangeKept(mediaItem, reason, "no queue track has its id")
                return
            }
            val r =
                when (reason) {
                    Player.MEDIA_ITEM_TRANSITION_REASON_AUTO ->
                        if (wrappedToStart) Reason.REPEAT else Reason.END
                    Player.MEDIA_ITEM_TRANSITION_REASON_SEEK -> Reason.USER_ACTION
                    Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED -> Reason.USER_ACTION
                    else -> null
                }
            notifyTrackChange(track, r)
            noteCastChangePassedOn(track, reason)
            mediaSessionManager?.onTrackChanged(track)
            rememberRecentTrack(track)
            checkUpcomingTracksForUrls(lookaheadCount)
            notifyTemporaryQueueChange()
        }
    }

    /** In-stream metadata (ICY StreamTitle, ID3 frames) arriving mid-playback. */
    @UnstableApi
    override fun onMetadata(metadata: Metadata) {
        val builder = MediaMetadata.Builder()
        var url: String? = null
        for (i in 0 until metadata.length()) {
            val entry = metadata.get(i)
            entry.populateMediaMetadata(builder)
            // populateMediaMetadata drops IcyInfo.url — radio providers put the
            // current track's artwork URL there, so read it off the entry directly.
            if (entry is IcyInfo && !entry.url.isNullOrEmpty()) url = entry.url
        }
        val merged = builder.build()
        var artist = merged.artist?.toString()
        var title = merged.title?.toString()
        // ICY streams pack both fields into one "Artist - Title" string
        val separator = if (artist == null) title?.indexOf(" - ") ?: -1 else -1
        if (separator > 0 && title != null && separator + 3 < title.length) {
            artist = title.substring(0, separator)
            title = title.substring(separator + 3)
        }
        val album = merged.albumTitle?.toString()
        val artworkUrl = merged.artworkUri?.toString()
        if (title == null && artist == null && album == null && url == null && artworkUrl == null) return
        core.notifyTimedMetadata(TimedMetadata(title, artist, album, url, artworkUrl))
    }

    override fun onTimelineChanged(
        timeline: androidx.media3.common.Timeline,
        reason: Int,
    ) {
        core.updatePauseAtStreamEnd()
        if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) {
            NitroPlayerMediaBrowserService.getInstance()?.onPlaylistsUpdated()
        }
    }

    /** Runs after the individual callbacks of a batch, when the player's getters are up to date. */
    override fun onEvents(
        player: Player,
        events: Player.Events,
    ) {
        core.reconcileStateChange()
        if (!core.isCastingField && player === core.exo.player &&
            events.containsAny(Player.EVENT_TRACKS_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_PLAYBACK_STATE_CHANGED)
        ) {
            val id = player.currentMediaItem?.mediaId?.let { core.extractTrackId(it) }.orEmpty()
            val format = selectedStreamFormat(player.currentTracks)
            core.streamFormatListeners.forEach {
                it(id, format.codec, format.kbps, format.sampleRate, format.bits)
            }
        }
        if (events.containsAny(Player.EVENT_TIMELINE_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION)) core.noteCastItem()
        if (events.contains(Player.EVENT_TIMELINE_CHANGED)) core.onCastTimelineEvents()
        if (events.containsAny(Player.EVENT_TIMELINE_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION)) core.syncCastSleepMark()
        // A live stream, a queue edge or a new timeline can change what previous / next / ±N skip can do
        if (events.containsAny(
                Player.EVENT_TIMELINE_CHANGED,
                Player.EVENT_MEDIA_ITEM_TRANSITION,
                Player.EVENT_AVAILABLE_COMMANDS_CHANGED,
                Player.EVENT_REPEAT_MODE_CHANGED,
            )
        ) {
            core.mediaSessionManager?.refreshStandardButtons()
        }
    }

    override fun onPlayWhenReadyChanged(
        playWhenReady: Boolean,
        reason: Int,
    ) {
        if (reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) {
            // The queue's end was reported first, and it stopped for a sleep timer
            if (core.stoppedToSleep) return
            // Paused at a converted stream's end: the song carries on, or the queue does, unless a timer stops it
            if (core.resumeCutStream() == CutStream.OVER) {
                if (core.sleepsAtEndOf(core.exo.currentMediaItem)) core.sleepAtTrackEnd() else core.exo.play()
            }
            return
        }
        if (playWhenReady) core.settleSleepOnPlay()
        if (!playWhenReady && reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST && core.undoCastSleepMarkPause()) return
        val r = if (reason == Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST) Reason.USER_ACTION else null
        core.updateJsKeepAlive()
        core.emitStateChange(r)
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        with(core) {
            // The queue's last track ends as the player pauses at it
            if (playbackState == Player.STATE_ENDED && resumeCutStream() != CutStream.OVER) return
            if (playbackState == Player.STATE_ENDED && sleepsAtEndOf(exo.currentMediaItem)) endSleepTimer(pausing = true)
            if (playbackState == Player.STATE_ENDED && currentRepeatMode == RepeatMode.PLAYLIST) {
                NitroPlayerLogger.note("queue ended, repeating from its first track")
                playNextStack.clear()
                upNextQueue.clear()
                currentTemporaryType = TrackPlayerCore.TemporaryType.NONE
                rebuildQueueAndPlayFromIndex(0)
                val firstTrack = currentTracks.getOrNull(0)
                if (firstTrack != null) notifyTrackChange(firstTrack, Reason.REPEAT)
                return
            }
            emitStateChange()
        }
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) {
            core.startProgressTicks()
            core.onPlaybackHealthy()
        }
        core.emitStateChange()
    }

    override fun onPositionDiscontinuity(
        oldPosition: Player.PositionInfo,
        newPosition: Player.PositionInfo,
        reason: Int,
    ) {
        if (reason == Player.DISCONTINUITY_REASON_SEEK) {
            core.isManuallySeeked = true
            val pos = core.trackPositionMs() / 1000.0
            val dur = core.trackDurationMs() / 1000.0
            core.notifySeek(pos, dur)
        }
    }

    override fun onPlayerError(error: PlaybackException) {
        // A failed receiver load never reports a transition
        core.clearCastLoadInFlight()
        core.handlePlayerError(error)
    }

    override fun onAudioSessionIdChanged(audioSessionId: Int) {
        if (audioSessionId != 0) {
            try {
                EqualizerCore.getInstance(core.context).initialize(audioSessionId)
            } catch (_: Exception) {
                // Non-critical — device may not support equalizer
            }
        }
    }
}
