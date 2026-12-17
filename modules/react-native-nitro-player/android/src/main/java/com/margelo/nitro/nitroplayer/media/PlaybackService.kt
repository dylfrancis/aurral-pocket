package com.margelo.nitro.nitroplayer.media

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Binder
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceBitmapLoader
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ForwardingTimeline
import androidx.media3.session.CacheBitmapLoader
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.margelo.nitro.nitroplayer.core.NitroPlayerLogger
import com.margelo.nitro.nitroplayer.core.checkUpcomingTracksForUrls
import com.margelo.nitro.nitroplayer.core.currentPlaysStream
import com.margelo.nitro.nitroplayer.core.pendingStreamSeekMs
import com.margelo.nitro.nitroplayer.core.seekOnQueue
import com.margelo.nitro.nitroplayer.core.streamOffsetMs
import com.margelo.nitro.nitroplayer.core.TrackPlayerCore
import com.margelo.nitro.nitroplayer.core.playFromMediaId
import com.margelo.nitro.nitroplayer.core.playOnQueue
import com.margelo.nitro.nitroplayer.core.prepareAgain
import com.margelo.nitro.nitroplayer.core.skipToNextOnQueue
import com.margelo.nitro.nitroplayer.core.skipToPreviousOnQueue
import com.margelo.nitro.nitroplayer.playlist.PlaylistManager

/**
 * Foreground service that **owns** the ExoPlayer and MediaSession.
 *
 * The player runs on the **main looper** so that Media3's
 * [MediaSessionService] can access it directly for automatic notification
 * management (foreground promotion, media-style notification, demotion).
 *
 * ExoPlayer does all heavy work (decoding, buffering, network I/O) on its
 * own internal threads — the application looper only handles lightweight
 * callbacks and control calls.
 */
@UnstableApi
class NitroPlayerPlaybackService : MediaSessionService() {

    companion object {
        /** What a converted stream adds to the session's commands, since a seek restarts it. */
        private val STREAM_SEEK_COMMANDS =
            intArrayOf(
                Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
                Player.COMMAND_SEEK_BACK,
                Player.COMMAND_SEEK_FORWARD,
            )

        const val ACTION_LOCAL_BIND = "com.margelo.nitro.nitroplayer.LOCAL_BIND"
        const val EXTRA_STARTED_FROM_NOTIFICATION = "com.margelo.nitro.nitroplayer.STARTED_FROM_NOTIFICATION"
        private const val PREFS_NAME = "NitroPlayerPlaybackService"
        private const val KEY_STOP_ON_TASK_REMOVED = "stopOnTaskRemoved"

        @Volatile
        private var stopOnTaskRemovedConfigured = false

        // Persisted: a service restarted without JS can still be swiped away. The first configure()
        // of a process decides, so an app that drops the option turns it off again.
        internal fun configureStopOnTaskRemoved(
            context: Context,
            enabled: Boolean?,
        ) {
            if (enabled == null && stopOnTaskRemovedConfigured) return
            stopOnTaskRemovedConfigured = true
            prefs(context).edit().putBoolean(KEY_STOP_ON_TASK_REMOVED, enabled ?: false).apply()
        }

        private fun prefs(context: Context) = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        @Volatile
        var notificationSmallIconResName: String? = null
            set(value) {
                field = value
                instance?.let { service ->
                    service.mainHandler.post { service.applyNotificationSmallIcon() }
                }
            }

        @Volatile
        private var instance: NitroPlayerPlaybackService? = null

        // Kept for the process, so a recreated service starts Cast again
        private var castStarted = false

        /** Starts Google Cast on the first call. Main thread only; null when Cast is unavailable. */
        internal fun startCast(): CastSessionController? {
            castStarted = true
            return instance?.run {
                if (castSessionController == null) initCast()
                castSessionController
            }
        }
    }

    // ── Created in onCreate ────────────────────────────────────────────────
    private lateinit var player: ExoPlayer
    private var mediaSession: MediaSession? = null
    private lateinit var sessionPlayer: Player
    private var notificationProvider: DefaultMediaNotificationProvider? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    // Puts the session back under the service (and its notification) once playback starts after a stopping swipe
    private val readdSessionListener =
        object : Player.Listener {
            override fun onPlayWhenReadyChanged(
                playWhenReady: Boolean,
                reason: Int,
            ) {
                val session = mediaSession ?: return
                if (playWhenReady && !isSessionAdded(session)) addSession(session)
            }
        }

    /** Owns the CastPlayer + Cast session lifecycle; null when Cast is unavailable. */
    private var castSessionController: CastSessionController? = null

    @Volatile
    var trackPlayerCore: TrackPlayerCore? = null

    // ── Binder exposed to TrackPlayerCore ──────────────────────────────────
    inner class LocalBinder : Binder() {
        val service: NitroPlayerPlaybackService get() = this@NitroPlayerPlaybackService
        val exoPlayer: ExoPlayer get() = player
        val session: MediaSession get() = mediaSession!!
        val handler: Handler get() = mainHandler
        val castController: CastSessionController? get() = castSessionController
    }

    private val localBinder = lazy { LocalBinder() }

    // ── Lifecycle ───────────────────────────────────────────────────────────

    override fun onCreate() {
        super.onCreate()
        NitroPlayerLogger.log("PlaybackService") { "onCreate" }
        instance = this

        // Build ExoPlayer on main looper (default)
        player = ExoPlayerBuilder.build(this)

        // The timeline is a window over the logical queue, so ExoPlayer's own prev/next would
        // only ever move inside it — remote Previous seeks to 0 instead of the previous track.
        // Route the remote controls through the same logical skips JS uses.
        sessionPlayer =
            object : ForwardingPlayer(player) {
                override fun seekToPrevious() {
                    trackPlayerCore?.skipToPreviousOnQueue() ?: super.seekToPrevious()
                }

                override fun seekToPreviousMediaItem() {
                    trackPlayerCore?.skipToPreviousOnQueue() ?: super.seekToPreviousMediaItem()
                }

                override fun seekToNext() {
                    trackPlayerCore?.skipToNextOnQueue() ?: super.seekToNext()
                }

                override fun seekToNextMediaItem() {
                    trackPlayerCore?.skipToNextOnQueue() ?: super.seekToNextMediaItem()
                }

                // A controller's pick would otherwise load every track at once, bypassing the window and lazy URLs
                override fun setMediaItems(
                    mediaItems: MutableList<MediaItem>,
                    resetPosition: Boolean,
                ) {
                    if (!playFromController(mediaItems, 0)) super.setMediaItems(mediaItems, resetPosition)
                }

                override fun setMediaItems(
                    mediaItems: MutableList<MediaItem>,
                    startIndex: Int,
                    startPositionMs: Long,
                ) {
                    if (!playFromController(mediaItems, startIndex)) super.setMediaItems(mediaItems, startIndex, startPositionMs)
                }

                // Queued behind the load above, in the order the controller sent them
                override fun prepare() {
                    trackPlayerCore?.let { core -> core.enqueue { core.prepareAgain("session prepare") } } ?: super.prepare()
                }

                override fun play() {
                    trackPlayerCore?.let { core -> core.enqueue { core.playOnQueue() } } ?: super.play()
                }

                // Transcoded streams lack a length header, so ExoPlayer reads them as live: no bar or position in the car
                override fun isCurrentMediaItemLive(): Boolean = super.isCurrentMediaItemLive() && knownDurationMs() == null

                override fun getDuration(): Long = streamDurationMs() ?: super.getDuration().takeIf { it != C.TIME_UNSET } ?: knownDurationMs() ?: C.TIME_UNSET

                private fun knownDurationMs(): Long? = currentMediaItem?.mediaMetadata?.durationMs?.takeIf { it > 0 }

                // A converted stream's own length runs from where it restarted
                private fun streamDurationMs(): Long? = if (playsStream()) knownDurationMs() else null

                override fun getContentDuration(): Long = streamDurationMs() ?: super.getContentDuration().takeIf { it != C.TIME_UNSET } ?: knownDurationMs() ?: C.TIME_UNSET

                // A converted stream can't seek, so a seek restarts it at the target; positions count from the track's start
                private fun streamOffsetMs(): Long = trackPlayerCore?.streamOffsetMs(currentMediaItem) ?: 0L

                private fun playsStream(): Boolean = trackPlayerCore?.currentPlaysStream() == true

                // A seek still waiting to start its stream already shows where it will play from
                private fun waitingSeekMs(): Long? = trackPlayerCore?.pendingStreamSeekMs(currentMediaItem)

                override fun getCurrentPosition(): Long = waitingSeekMs() ?: (super.getCurrentPosition() + streamOffsetMs())

                override fun getContentPosition(): Long = waitingSeekMs() ?: (super.getContentPosition() + streamOffsetMs())

                override fun isCurrentMediaItemDynamic(): Boolean = super.isCurrentMediaItemDynamic() && streamDurationMs() == null

                // Media3 controllers read the window, not the getters above: without this a converted stream
                // reads there as a live item that can't seek, whatever the commands say
                override fun getCurrentTimeline(): Timeline {
                    val timeline = super.getCurrentTimeline()
                    val durationMs = streamDurationMs() ?: return timeline
                    return if (timeline.isEmpty) timeline else StreamTimeline(timeline, currentMediaItemIndex, durationMs)
                }

                override fun getBufferedPosition(): Long = super.getBufferedPosition() + streamOffsetMs()

                override fun getContentBufferedPosition(): Long = super.getContentBufferedPosition() + streamOffsetMs()

                override fun isCurrentMediaItemSeekable(): Boolean = super.isCurrentMediaItemSeekable() || playsStream()

                override fun getAvailableCommands(): Player.Commands {
                    val commands = super.getAvailableCommands()
                    return if (playsStream()) commands.buildUpon().addAll(*STREAM_SEEK_COMMANDS).build() else commands
                }

                override fun isCommandAvailable(command: Int): Boolean = super.isCommandAvailable(command) || (command in STREAM_SEEK_COMMANDS && playsStream())

                override fun seekTo(positionMs: Long) {
                    if (!seekStream(positionMs)) super.seekTo(positionMs)
                }

                override fun seekTo(
                    mediaItemIndex: Int,
                    positionMs: Long,
                ) {
                    if (mediaItemIndex != currentMediaItemIndex || !seekStream(positionMs)) super.seekTo(mediaItemIndex, positionMs)
                }

                override fun seekBack() {
                    if (!seekStream(currentPosition - seekBackIncrement)) super.seekBack()
                }

                override fun seekForward() {
                    if (!seekStream(currentPosition + seekForwardIncrement)) super.seekForward()
                }

                private fun seekStream(positionMs: Long): Boolean {
                    val core = trackPlayerCore ?: return false
                    if (!core.currentPlaysStream()) return false
                    core.enqueue { core.seekOnQueue(positionMs.coerceAtLeast(0L) / 1000.0) }
                    return true
                }

                private fun playFromController(
                    mediaItems: List<MediaItem>,
                    startIndex: Int,
                ): Boolean {
                    val mediaId = mediaItems.getOrNull(maxOf(startIndex, 0))?.mediaId ?: return false
                    if (mediaId == currentMediaItem?.mediaId && playerError == null) {
                        // Re-picking a song still waiting for its URL asks the app for it again
                        if (currentMediaItem?.localConfiguration?.uri == Uri.EMPTY) {
                            trackPlayerCore?.let { core -> core.enqueue { core.checkUpcomingTracksForUrls(core.lookaheadCount, force = true) } }
                        }
                        return true
                    }
                    return trackPlayerCore?.playFromMediaId(mediaId) == true
                }
            }

        // Build MediaSession
        val playlistManager = PlaylistManager.getInstance(this)
        mediaSession = MediaSession
            .Builder(this, sessionPlayer)
            .setCallback(MediaSessionCallbackFactory.create(this, playlistManager))
            // Artwork loads through the same header-aware HTTP stack as the stream, so a
            // track's extraPayload.artworkHeaders reach the notification and lock screen.
            .setBitmapLoader(
                CacheBitmapLoader(
                    DataSourceBitmapLoader
                        .Builder(this)
                        .setDataSourceFactory(DefaultDataSource.Factory(this, AuthAwareHttpDataSourceFactory()))
                        .build(),
                ),
            )
            .apply { buildSessionActivity()?.let { setSessionActivity(it) } }
            .build()

        val provider = DefaultMediaNotificationProvider.Builder(this).build()
        notificationProvider = provider
        applyNotificationSmallIcon()
        setMediaNotificationProvider(provider)

        addSession(mediaSession!!)
        player.addListener(readdSessionListener)

        if (castStarted) initCast()
    }

    /** Initialize Google Cast; see [CastSessionFactory] (null when Cast is unavailable or not compiled in). */
    private fun initCast() {
        castSessionController =
            CastSessionFactory.create(
                context = this,
                localPlayer = player,
                localSessionPlayer = sessionPlayer,
                mediaSession = mediaSession!!,
                mainHandler = mainHandler,
            )
        castSessionController?.castPlayer?.addListener(readdSessionListener)
    }

    // Content intent for the notification tap — newer Android has no fallback without it
    private fun buildSessionActivity(): PendingIntent? {
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return null
        launch.putExtra(EXTRA_STARTED_FROM_NOTIFICATION, true)
        return PendingIntent.getActivity(
            this,
            0,
            launch,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    private fun applyNotificationSmallIcon() {
        val name = notificationSmallIconResName ?: return
        val provider = notificationProvider ?: return
        val resId = resources.getIdentifier(name, "drawable", packageName)
        if (resId == 0) {
            NitroPlayerLogger.log("PlaybackService") {
                "androidNotificationIcon '$name' not found in drawable resources — using default"
            }
            return
        }
        provider.setSmallIcon(resId)

        // Live Refresh :)
        val session = mediaSession
        if (session != null && session.player.isPlaying) {
            try {
                onUpdateNotification(session, false)
            } catch (e: Exception) {
                NitroPlayerLogger.log("PlaybackService") { "notification refresh failed: ${e.message}" }
            }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? =
        mediaSession

    override fun onBind(intent: Intent?): IBinder? {
        if (intent?.action == ACTION_LOCAL_BIND) {
            return localBinder.value
        }
        return super.onBind(intent)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val session = mediaSession
        // Not while casting or in the car: swiping the phone app away shouldn't stop the TV or the car
        val stopOnTaskRemoved =
            prefs(this).getBoolean(KEY_STOP_ON_TASK_REMOVED, false) &&
                session?.player === sessionPlayer &&
                !NitroPlayerMediaBrowserService.isAndroidAutoConnected
        if (stopOnTaskRemoved) {
            NitroPlayerLogger.log("PlaybackService") { "task removed: pausing playback (androidStopOnTaskRemoved)" }
            // Not pauseAllPlayersAndStopSelf(): it turns off Media3's paused-foreground grace for good.
            // The JS side stays bound, so the service isn't destroyed and Media3 would keep the paused
            // notification; removing the session drops it. readdSessionListener adds it back on play.
            session?.player?.pause()
            session?.takeIf { isSessionAdded(it) }?.let { removeSession(it) }
            stopSelf()
            return
        }
        if (session == null || !session.player.playWhenReady) {
            stopSelf()
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        NitroPlayerLogger.log("PlaybackService") { "onDestroy" }
        if (instance === this) instance = null
        notificationProvider = null
        castSessionController?.release()
        castSessionController = null
        mediaSession?.release()
        mediaSession = null
        player.release()
        super.onDestroy()
    }
}

/**
 * [timeline] with the window at [streamIndex], a converted stream, shown as the finite song it is: it can seek
 * (a seek restarts it), it isn't live, and it has its track's length.
 */
@UnstableApi
private class StreamTimeline(
    timeline: Timeline,
    private val streamIndex: Int,
    private val durationMs: Long,
) : ForwardingTimeline(timeline) {
    override fun getWindow(
        windowIndex: Int,
        window: Window,
        defaultPositionProjectionUs: Long,
    ): Window {
        super.getWindow(windowIndex, window, defaultPositionProjectionUs)
        if (windowIndex == streamIndex) {
            window.isSeekable = true
            window.isDynamic = false
            window.liveConfiguration = null
            window.durationUs = durationMs * 1000
        }
        return window
    }

    override fun getPeriod(
        periodIndex: Int,
        period: Period,
        setIds: Boolean,
    ): Period {
        super.getPeriod(periodIndex, period, setIds)
        if (period.windowIndex == streamIndex && period.durationUs == C.TIME_UNSET) period.durationUs = durationMs * 1000
        return period
    }
}
