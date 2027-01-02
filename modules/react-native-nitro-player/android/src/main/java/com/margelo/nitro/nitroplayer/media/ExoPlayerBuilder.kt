package com.margelo.nitro.nitroplayer.media

import android.content.Context
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.LoadControl
import androidx.media3.exoplayer.analytics.PlayerId
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.TrackGroupArray
import androidx.media3.exoplayer.trackselection.ExoTrackSelection
import androidx.media3.exoplayer.upstream.Allocator
import com.margelo.nitro.nitroplayer.core.LoadErrorPolicy
import com.margelo.nitro.nitroplayer.core.NitroPlayerLogger
import com.margelo.nitro.nitroplayer.core.STREAM_CACHE_KEY
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.ShuffleOrder

/**
 * Builds an [ExoPlayer] with the standard NitroPlayer configuration.
 * The player uses the main application looper so that Media3's
 * [MediaSessionService] notification system works without thread conflicts.
 */
@UnstableApi
object ExoPlayerBuilder {
    const val DEFAULT_REMOTE_SKIP_INTERVAL_MS = 15_000L

    fun build(context: Context): ExoPlayer {
        val loadControl =
            DefaultLoadControl
                .Builder()
                .setBufferDurationsMs(
                    // minBufferMs
                    30_000,
                    // maxBufferMs
                    120_000,
                    // bufferForPlayback
                    2_500,
                    // bufferForRebuffer
                    5_000,
                ).setBackBuffer(30_000, /* retainBackBufferFromKeyframe */ true)
                .setTargetBufferBytes(C.LENGTH_UNSET)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build()
                .let { ReadAheadLoadControl(it) }

        val audioAttrs =
            AudioAttributes
                .Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build()

        // DefaultDataSource routes http/https through AuthAwareHttpDataSourceFactory (so custom
        // request headers can be injected) while handling file://, content:// and asset:// natively.
        // HeadDataSource reads the first seconds of a song from the phone when the app keeps them.
        val dataSourceFactory = DefaultDataSource.Factory(context, HeadDataSource.Factory(AuthAwareHttpDataSourceFactory()))
        val loadErrorPolicy = LoadErrorPolicy(context.applicationContext)
        val mediaSourceFactory =
            DefaultMediaSourceFactory(context)
                .setDataSourceFactory(dataSourceFactory)
                .setLoadErrorHandlingPolicy(loadErrorPolicy)

        return ExoPlayer
            .Builder(context)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(mediaSourceFactory)
            .setSeekBackIncrementMs(DEFAULT_REMOTE_SKIP_INTERVAL_MS)
            .setSeekForwardIncrementMs(DEFAULT_REMOTE_SKIP_INTERVAL_MS)
            .setAudioAttributes(audioAttrs, /* handleAudioFocus */ true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .setPauseAtEndOfMediaItems(false)
            .build()
            .apply {
                // Queue order is ours; a controller's shuffle toggle must not randomize the window.
                setShuffleOrder(ShuffleOrder.UnshuffledShuffleOrder(0))
                addListener(loadErrorPolicy)
            }
    }
}

/**
 * A converted stream can't be picked up after its connection closes, and a full buffer stops the reading for a
 * minute or more, long enough for a proxy to close a connection nothing is read from. So a converted stream is
 * read to its end as fast as it comes, a few megabytes for a song.
 *
 * An original from the server keeps reading while what the player holds fits [delegate]'s budget for audio.
 * [delegate] alone leaves it unread from 120 s ahead down to 30 s, past the 60 s after which nginx and Angie close
 * it (`send_timeout`), and a refill mark can't help: ExoPlayer asks again only after each megabyte it reads, a
 * minute of audio at 128 kbps.
 *
 * Forwards every method ExoPlayer calls: the ones left out are older forms it no longer uses.
 */
@UnstableApi
private class ReadAheadLoadControl(
    private val delegate: LoadControl,
) : LoadControl {
    // Only read and written on the playback thread, where ExoPlayer asks
    private val window = Timeline.Window()
    private val period = Timeline.Period()
    private var cappedPeriodUid: Any? = null

    override fun shouldContinueLoading(parameters: LoadControl.Parameters): Boolean {
        // Asked first every time: it keeps its own state of whether it is loading
        if (delegate.shouldContinueLoading(parameters)) return true
        val localConfiguration = loadingMediaItem(parameters)?.localConfiguration ?: return false
        val heldBytes = delegate.getAllocator(parameters.playerId).totalBytesAllocated
        if (localConfiguration.customCacheKey != STREAM_CACHE_KEY) {
            val scheme = localConfiguration.uri.scheme
            return (scheme == "http" || scheme == "https") &&
                parameters.bufferedDurationUs < MAX_STREAM_BUFFER_US &&
                heldBytes < DefaultLoadControl.DEFAULT_AUDIO_BUFFER_SIZE
        }
        if (parameters.bufferedDurationUs < MAX_STREAM_BUFFER_US && heldBytes < MAX_STREAM_BUFFER_BYTES) return true
        // A stream that never ends must not fill the memory
        val periodUid = parameters.mediaPeriodId.periodUid
        if (cappedPeriodUid != periodUid) {
            cappedPeriodUid = periodUid
            NitroPlayerLogger.note("stream read ahead capped, buffering as other tracks: buffered=${NitroPlayerLogger.formatSeconds(parameters.bufferedDurationUs / 1000)}s held=${heldBytes / 1024}KB")
        }
        return false
    }

    /** The item being loaded. A converted stream's is marked with [STREAM_CACHE_KEY]. */
    private fun loadingMediaItem(parameters: LoadControl.Parameters): MediaItem? {
        val timeline = parameters.timeline
        if (timeline.isEmpty) return null
        val periodIndex = timeline.getIndexOfPeriod(parameters.mediaPeriodId.periodUid)
        if (periodIndex == C.INDEX_UNSET) return null
        val windowIndex = timeline.getPeriod(periodIndex, period).windowIndex
        return timeline.getWindow(windowIndex, window).mediaItem
    }

    override fun onPrepared(playerId: PlayerId) = delegate.onPrepared(playerId)

    override fun onTracksSelected(
        parameters: LoadControl.Parameters,
        trackGroups: TrackGroupArray,
        trackSelections: Array<out ExoTrackSelection?>,
    ) = delegate.onTracksSelected(parameters, trackGroups, trackSelections)

    override fun onStopped(playerId: PlayerId) = delegate.onStopped(playerId)

    override fun onReleased(playerId: PlayerId) = delegate.onReleased(playerId)

    override fun getAllocator(playerId: PlayerId): Allocator = delegate.getAllocator(playerId)

    override fun getBackBufferDurationUs(playerId: PlayerId): Long = delegate.getBackBufferDurationUs(playerId)

    override fun retainBackBufferFromKeyframe(playerId: PlayerId): Boolean = delegate.retainBackBufferFromKeyframe(playerId)

    override fun shouldStartPlayback(parameters: LoadControl.Parameters): Boolean = delegate.shouldStartPlayback(parameters)

    override fun shouldContinuePreloading(
        playerId: PlayerId,
        timeline: Timeline,
        mediaPeriodId: MediaSource.MediaPeriodId,
        bufferedDurationUs: Long,
    ): Boolean = delegate.shouldContinuePreloading(playerId, timeline, mediaPeriodId, bufferedDurationUs)

    private companion object {
        const val MAX_STREAM_BUFFER_US = 45 * 60 * 1_000_000L
        const val MAX_STREAM_BUFFER_BYTES = 64 * 1024 * 1024
    }
}
