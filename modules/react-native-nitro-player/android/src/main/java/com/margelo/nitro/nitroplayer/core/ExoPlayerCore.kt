package com.margelo.nitro.nitroplayer.core

import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Timeline

/**
 * Thin wrapper around the **currently active** Media3 [Player].
 *
 * This is normally the service-owned `ExoPlayer` (local playback) but can be
 * swapped to a `CastPlayer` while a Google Cast session is active — both
 * implement the same [Player] interface, so every delegation method below works
 * unchanged regardless of which backend is playing. The wrapper instance is
 * reassigned (see `TrackPlayerCast.switchToPlayer`) when the backend changes.
 */
class ExoPlayerCore(
    player: Player,
    /**
     * While casting, the song each receiver item holds, by its id. media3 describes only the items the receiver's
     * status names (the playing one and the next), and forgets one whose song was removed and added again.
     */
    private val castItems: Map<Any, MediaItem>? = null,
) {
    /** The underlying active player instance — accessible for wiring. */
    internal val player: Player = player

    private val window = Timeline.Window()

    // ── Playback ───────────────────────────────────────────────────────────
    fun play() = player.play()

    fun pause() = player.pause()

    fun seekTo(positionMs: Long) = player.seekTo(positionMs)

    fun seekToNext() = player.seekToNextMediaItem()

    fun hasNextMediaItem(): Boolean = player.hasNextMediaItem()

    fun setRepeatMode(mode: Int) {
        player.repeatMode = mode
    }

    fun setVolume(volume: Float) {
        player.volume = volume
    }

    fun setPlaybackSpeed(speed: Float) = player.setPlaybackSpeed(speed)

    fun getPlaybackSpeed(): Float = player.playbackParameters.speed

    // ── Queue mutations ────────────────────────────────────────────────────
    // A lazy track's empty URI fails as "Source error"; stay idle until updateTracks supplies it
    fun prepare() {
        if (isLazyCurrent()) return
        player.prepare()
    }

    // A prepared player loads a new current item by itself, so idle it while that item still has no URI
    fun holdLazyCurrent() {
        if (isLazyCurrent() && player.playbackState != Player.STATE_IDLE) player.stop()
    }

    private fun isLazyCurrent(): Boolean = player.currentMediaItem?.localConfiguration?.uri == Uri.EMPTY

    fun seekToDefaultPosition(windowIndex: Int) = player.seekToDefaultPosition(windowIndex)

    fun clearMediaItems() = player.clearMediaItems()

    fun setMediaItems(
        items: List<MediaItem>,
        resetPosition: Boolean = false,
    ) {
        player.setMediaItems(items, resetPosition)
        holdLazyCurrent()
    }

    fun addMediaItems(items: List<MediaItem>) = player.addMediaItems(items)

    fun removeMediaItems(
        fromIndex: Int,
        toIndex: Int,
    ) = player.removeMediaItems(fromIndex, toIndex)

    fun replaceMediaItem(
        index: Int,
        item: MediaItem,
    ) = player.replaceMediaItem(index, item)

    // ── Listener wiring ────────────────────────────────────────────────────
    fun addListener(listener: Player.Listener) = player.addListener(listener)

    fun removeListener(listener: Player.Listener) = player.removeListener(listener)

    // ── State reads ────────────────────────────────────────────────────────
    val playbackState: Int get() = player.playbackState
    val isPlaying: Boolean get() = player.isPlaying
    var playWhenReady: Boolean
        get() = player.playWhenReady
        set(value) {
            player.playWhenReady = value
        }
    val currentMediaItem: MediaItem? get() = player.currentMediaItem?.let { knownItem(player.currentMediaItemIndex, it) }
    val currentMediaItemIndex: Int get() = player.currentMediaItemIndex

    fun getMediaItemAt(index: Int): MediaItem = knownItem(index, player.getMediaItemAt(index))

    private fun knownItem(
        index: Int,
        reported: MediaItem,
    ): MediaItem {
        val known = castItems ?: return reported
        val timeline = player.currentTimeline
        if (index !in 0 until timeline.windowCount) return reported
        return known[timeline.getWindow(index, window).uid] ?: reported
    }
    val currentPosition: Long get() = player.currentPosition
    val duration: Long get() = player.duration
    val mediaItemCount: Int get() = player.mediaItemCount
}
