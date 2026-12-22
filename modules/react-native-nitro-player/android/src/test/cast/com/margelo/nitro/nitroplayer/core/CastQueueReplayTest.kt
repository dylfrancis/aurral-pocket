package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.cast.CastPlayer
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import androidx.media3.session.MediaSession
import androidx.mediarouter.media.MediaRouter
import androidx.test.core.app.ApplicationProvider
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaQueueItem
import com.google.android.gms.cast.MediaStatus
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManager
import com.google.android.gms.cast.framework.media.MediaQueue
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import com.google.android.gms.common.api.PendingResult
import com.google.android.gms.common.api.ResultCallback
import com.google.android.gms.common.api.Status
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.media.CastSessionController
import com.margelo.nitro.nitroplayer.media.NitroMediaItemConverter
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito
import org.mockito.kotlin.any
import org.mockito.kotlin.anyOrNull
import org.mockito.kotlin.doAnswer
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.LooperMode
import java.io.File
import java.time.Duration

/**
 * Replays a tester's Cast session against the engine's real Kotlin and media3's real Cast player, with a simulated
 * speaker behind a mocked Cast SDK. The speaker is a model, built from media3's source and the tester's log:
 * - its status names only the playing item and the next one (media3 then has no song for the rest);
 * - each command is applied in order, after a delay (a load 500 ms, anything else 150 ms);
 * - an insert sent while a removal is still on its way is dropped (what the tester's speaker did).
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class CastQueueReplayTest {
    private lateinit var app: Application
    private lateinit var main: Handler
    private lateinit var core: TrackPlayerCore
    private lateinit var speaker: FakeSpeaker
    private val tracks =
        (0 until 91).map { i ->
            val id = "t%02d".format(i)
            TrackItem(id, "Song $i", "Artist", "Album", 200.0, "http://server.test/stream/$id", null, null)
        }
    private val appSaw = ArrayList<String>()
    private val engineLines = ArrayList<String>()
    private val problems = ArrayList<String>()
    private var simMs = 0L
    private var logRead = 0
    private val logFile get() = File(app.cacheDir, "player-engine.log")

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        main = Handler(Looper.getMainLooper())
        logFile.delete()
        val local = IdlePlayer()
        core = engineCore(app, local)
        core.currentPlaylistId = "pl"
        core.currentTracks = tracks
        core.currentTrackIndex = 0
        // The app: follows each song change and answers Cast URL requests, as lib/player/cast-playback.ts does
        core.addOnChangeTrackListener { track, _ ->
            appSaw += track.id
            main.postDelayed({ supplyCastUrls(track.id) }, 30)
        }
        core.addOnTracksNeedCastUrlsListener { asked -> asked.firstOrNull()?.let { t -> main.postDelayed({ supplyCastUrls(t.id) }, 40) } }
        speaker = FakeSpeaker(main)
        val castPlayer = CastPlayer(speaker.castContext, NitroMediaItemConverter(), 15_000, 15_000)
        core.castSessionController =
            CastSessionController(speaker.castContext, castPlayer, local, local, mock<MediaSession>(), main, mock<MediaRouter>())
        idle(100)
        engineLines.clear()
    }

    /** The app's window: 10 songs back, 40 ahead, as castWindow in lib/player/cast.ts. */
    private fun supplyCastUrls(aroundId: String) {
        val i = core.currentTracks.indexOfFirst { it.id == aroundId }
        if (i < 0) return
        val list = core.currentTracks
        val window = list.subList(maxOf(0, i + 40 - 50), minOf(list.size, i + 40))
        core.setCastUrlsOnQueue(window.associate { it.id to "http://relay.test/k-${it.id}#type=audio%2Fflac" })
    }

    @Test
    fun replaysTheTestersSession() {
        say("hand-off to the speaker: 91 songs, song t00 playing")
        core.switchToCastPlayer()
        idle(3_000)
        check("after the hand-off")

        repeat(3) {
            say("Next")
            core.skipToNextOnQueue()
            idle(3_000)
            check("after Next")
        }
        idle(15_000)
        check("15 s later")

        repeat(2) {
            say("Next")
            core.skipToNextOnQueue()
            idle(20_000)
            check("after Next")
        }

        repeat(4) {
            say("the song ends on the speaker")
            speaker.finishSong()
            idle(20_000)
            check("after the song ended")
        }

        val removeAt = core.currentTrackIndex + 3
        say("the listener removes ${core.currentTracks[removeAt].id}, three songs ahead")
        core.currentTracks = core.currentTracks.filterIndexed { i, _ -> i != removeAt }
        core.rebuildQueueFromCurrentPosition()
        idle(20_000)
        check("after the removal")

        repeat(3) {
            say("the song ends on the speaker")
            speaker.finishSong()
            idle(20_000)
            check("after the song ended")
        }

        val timeouts = engineLines.count { "not reported in time" in it }
        println("\n== result ==")
        println("edits not reported in time: $timeouts")
        println("inserts the speaker dropped: ${speaker.droppedInserts}")
        println("problems: ${problems.size}")
        problems.forEach { println("  - $it") }
        assertTrue("edits not reported in time: $timeouts", timeouts == 0)
        assertTrue("problems:\n" + problems.joinToString("\n"), problems.isEmpty())
    }

    /** A second Next while the first one's top-up is in flight sends a new queue that starts on the old next song. */
    @Test
    fun quickNextPressesReloadOntoTheNextSong() {
        say("hand-off to the speaker: 91 songs, song t00 playing")
        core.switchToCastPlayer()
        idle(3_000)
        check("after the hand-off")
        repeat(3) {
            say("Next, then Next again 100 ms later")
            core.skipToNextOnQueue()
            idle(100)
            core.skipToNextOnQueue()
            idle(6_000)
            check("after two quick Nexts")
        }
        repeat(3) {
            say("the song ends on the speaker")
            speaker.finishSong()
            idle(6_000)
            check("after the song ended")
        }
        val timeouts = engineLines.count { "not reported in time" in it }
        println("\n== result ==")
        println("edits not reported in time: $timeouts")
        println("problems: ${problems.size}")
        problems.forEach { println("  - $it") }
        assertTrue("edits not reported in time: $timeouts", timeouts == 0)
        assertTrue("problems:\n" + problems.joinToString("\n"), problems.isEmpty())
    }

    /** The app's player shows the song's length, not an empty one it can't seek in. */
    @Test
    fun reportsTheSongsLengthWhenTheSpeakerHasNone() {
        speaker.reportsLength = false
        val lengths = ArrayList<Double>()
        core.addOnPlaybackProgressChangeListener { _, duration, _ -> lengths += duration }
        core.switchToCastPlayer()
        idle(3_000)
        assertTrue("no progress reported while casting", lengths.isNotEmpty())
        assertTrue("lengths reported: $lengths", lengths.all { it == 200.0 })
    }

    /** Paused from the phone, the next song's first moment would be heard, so the speaker is told ahead to stop there. */
    @Test
    fun theSpeakerPausesOnTheSongAfterTheOneASleepTimerStopsAfter() {
        castWithSleepTimer(SleepStop.CurrentTrackEnd)
        assertEquals("the speaker is told ahead", listOf("t01"), speaker.pausesOn())
        speaker.finishSong()
        assertTrue("it pauses by itself", speaker.isPaused)
        idle(3_000)
        assertSleptOn("t01")

        core.playOnQueue()
        idle(1_000)
        speaker.finishSong()
        idle(3_000)
        assertEquals("t02", speaker.currentTrack())
        assertFalse("the timer is used once", speaker.isPaused)
        assertEquals("going back to t01 plays it", emptyList<String>(), speaker.pausesOn())
    }

    @Test
    fun aSkipWhileCastingMovesTheSleepTimerAlong() {
        castWithSleepTimer(SleepStop.CurrentTrackEnd)
        core.skipToNextOnQueue()
        idle(3_000)
        assertEquals("t01", speaker.currentTrack())
        assertFalse("the skip plays", speaker.isPaused)
        assertEquals(listOf("t02"), speaker.pausesOn())
        speaker.finishSong()
        idle(3_000)
        assertSleptOn("t02")
    }

    /** The notification's Next goes straight to the speaker, which pauses on the marked song. */
    @Test
    fun aSkipFromTheNotificationPlaysOnPastTheMark() {
        castWithSleepTimer(SleepStop.CurrentTrackEnd)
        core.exo.player.seekToNextMediaItem()
        idle(3_000)
        assertEquals("t01", speaker.currentTrack())
        assertFalse("the skip plays", speaker.isPaused)
        speaker.finishSong()
        idle(3_000)
        assertSleptOn("t02")
        assertEquals("going back to t01 plays it", listOf("t02"), speaker.pausesOn())
    }

    @Test
    fun turningASleepTimerOffWhileCastingPlaysOn() {
        castWithSleepTimer(SleepStop.CurrentTrackEnd)
        core.setSleepStopOnQueue(null)
        idle(1_000)
        assertEquals(emptyList<String>(), speaker.pausesOn())
        speaker.finishSong()
        idle(3_000)
        assertFalse(speaker.isPaused)
        assertEquals(0, sleeps)
    }

    /** The phone stays awake for it, so a time pauses the speaker where it is. */
    @Test
    fun aTimePausesTheSpeaker() {
        castWithSleepTimer(SleepStop.At(SystemClock.elapsedRealtime() + 20_000))
        idle(15_000)
        assertFalse(speaker.isPaused)
        idle(5_000)
        assertSleptOn("t00")
    }

    private var sleeps = 0

    private fun castWithSleepTimer(stop: SleepStop) {
        core.addOnSleepTimerEndListener { sleeps++ }
        // Hands the queue to the speaker, whose session is already there
        core.castSessionController!!.attachCore(core)
        idle(3_000)
        core.setSleepStopOnQueue(stop)
        idle(1_000)
    }

    private fun assertSleptOn(track: String) {
        assertEquals(track, speaker.currentTrack())
        assertTrue("the speaker plays on", speaker.isPaused)
        assertFalse("Pocket thinks it plays", core.exo.playWhenReady)
        assertEquals("the app hears once", 1, sleeps)
        assertNull(core.sleepStop)
    }

    /** Pocket and the speaker agree on the song, and the speaker holds the songs that follow it. */
    private fun check(moment: String) {
        val onSpeaker = speaker.currentTrack()
        val shown = appSaw.lastOrNull()
        val expected = core.currentTracks.drop(core.currentTrackIndex + 1).take(20).map { it.id }
        val upcoming = speaker.upcomingTracks()
        println(
            "  [t=%5.1fs] check $moment: speaker on %s, Pocket shows %s, engine index %d, speaker holds %d after it"
                .format(simMs / 1000.0, onSpeaker ?: "nothing", shown, core.currentTrackIndex, upcoming.size),
        )
        if (onSpeaker == null) problems += "$moment: the speaker stopped (nothing queued) at t=${simMs / 1000}s"
        if (onSpeaker != shown) problems += "$moment: speaker on $onSpeaker, Pocket shows $shown"
        if (onSpeaker != null && core.currentTracks.getOrNull(core.currentTrackIndex)?.id != onSpeaker) {
            problems += "$moment: engine index ${core.currentTrackIndex} is not the speaker's $onSpeaker"
        }
        if (upcoming.take(expected.size) != expected) {
            problems += "$moment: speaker holds ${upcoming.take(5)}… (${upcoming.size}) after the song, expected ${expected.take(5)}…"
        }
    }

    private fun say(what: String) {
        println("  [t=%5.1fs] >>> %s".format(simMs / 1000.0, what))
    }

    private fun idle(ms: Long) {
        var left = ms
        while (left > 0) {
            val step = minOf(left, 250L)
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(step))
            simMs += step
            left -= step
            drainLogs()
        }
    }

    private fun drainLogs() {
        Thread.sleep(5)
        speaker.drainLog().forEach { println("  [t=%5.1fs]     speaker: %s".format(simMs / 1000.0, it)) }
        if (!logFile.exists()) return
        val lines = logFile.readLines()
        if (lines.size <= logRead) return
        lines.subList(logRead, lines.size).forEach { raw ->
            val line = raw.substringAfter(" android ", raw)
            engineLines += line
            println("  [t=%5.1fs] engine: %s".format(simMs / 1000.0, line))
        }
        logRead = lines.size
    }

    /** The phone's own player before the hand-off: does nothing, reports playing. */
    private class IdlePlayer : SimpleBasePlayer(Looper.getMainLooper()) {
        override fun getState(): State =
            State
                .Builder()
                .setAvailableCommands(Player.Commands.EMPTY)
                .setPlayWhenReady(true, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
                .build()
    }
}

/** A Cast speaker behind mocked Cast SDK objects. See [CastQueueReplayTest] for what it models. */
class FakeSpeaker(
    private val main: Handler,
) {
    private class Entry(
        val id: Int,
        val media: MediaInfo,
    ) {
        /** Off: the speaker pauses on reaching it. */
        var autoplay = true
        val track: String get() = media.contentId.substringAfter(':')
        val queueItem: MediaQueueItem by lazy {
            mock<MediaQueueItem>().also {
                whenever(it.itemId).thenReturn(id)
                whenever(it.media).thenReturn(media)
                whenever(it.startTime).thenReturn(0.0)
                whenever(it.autoplay).thenAnswer { autoplay }
            }
        }
    }

    private val queue = ArrayList<Entry>()
    private var currentId = 0
    private var nextItemId = 1
    private var loaded = false
    private var busyUntil = 0L
    private var removalsOnTheirWay = 0
    var isPaused = false
        private set
    var droppedInserts = 0
        private set

    /** Off: reports no length for its songs, whatever it was told, as a speaker can for a conversion it reads as it comes. */
    var reportsLength = true
    private val pendingLog = ArrayList<String>()
    private val statusCallbacks = ArrayList<RemoteMediaClient.Callback>()
    private val queueCallbacks = ArrayList<MediaQueue.Callback>()

    val castContext: CastContext = mock()
    private val client: RemoteMediaClient
    private val mediaQueue: MediaQueue = mock()
    private val mediaStatus: MediaStatus = mock()

    init {
        val ok = mock<RemoteMediaClient.MediaChannelResult>()
        whenever(ok.status).thenReturn(Status(0))
        fun pending(afterMs: Long = 50): PendingResult<RemoteMediaClient.MediaChannelResult> {
            val result = mock<PendingResult<RemoteMediaClient.MediaChannelResult>>()
            doAnswer { inv ->
                val cb = inv.getArgument<ResultCallback<RemoteMediaClient.MediaChannelResult>>(0)
                main.postDelayed({ cb.onResult(ok) }, afterMs)
                null
            }.whenever(result).setResultCallback(any<ResultCallback<RemoteMediaClient.MediaChannelResult>>())
            return result
        }
        client =
            Mockito.mock(RemoteMediaClient::class.java) { inv ->
                if (PendingResult::class.java.isAssignableFrom(inv.method.returnType)) {
                    pending()
                } else {
                    Mockito.RETURNS_DEFAULTS.answer(inv)
                }
            }
        val sessionManager = mock<SessionManager>()
        val session = mock<CastSession>()
        whenever(castContext.sessionManager).thenReturn(sessionManager)
        whenever(sessionManager.currentCastSession).thenReturn(session)
        whenever(session.remoteMediaClient).thenReturn(client)
        whenever(session.volume).thenReturn(1.0)

        doAnswer { queueCallbacks += it.getArgument<MediaQueue.Callback>(0) }.whenever(mediaQueue).registerCallback(any())
        whenever(mediaQueue.itemIds).thenAnswer { queue.map { it.id }.toIntArray() }
        whenever(mediaQueue.itemCount).thenAnswer { queue.size }

        whenever(mediaStatus.mediaInfo).thenAnswer { current()?.media }
        whenever(mediaStatus.currentItemId).thenAnswer { currentId }
        whenever(mediaStatus.queueItems).thenAnswer { described() }
        whenever(mediaStatus.getItemById(any())).thenAnswer { inv -> queue.firstOrNull { it.id == inv.getArgument<Int>(0) }?.queueItem }
        whenever(mediaStatus.queueRepeatMode).thenReturn(MediaStatus.REPEAT_MODE_REPEAT_OFF)
        whenever(mediaStatus.playbackRate).thenReturn(1.0)
        whenever(mediaStatus.streamVolume).thenReturn(1.0)
        whenever(mediaStatus.playerState).thenAnswer { playerState() }
        whenever(mediaStatus.queueItemCount).thenAnswer { queue.size }

        whenever(client.mediaStatus).thenAnswer { if (loaded) mediaStatus else null }
        whenever(client.mediaQueue).thenReturn(mediaQueue)
        whenever(client.currentItem).thenAnswer { current()?.queueItem }
        whenever(client.playerState).thenAnswer { playerState() }
        whenever(client.isPaused).thenAnswer { isPaused }
        whenever(client.isPlaying).thenAnswer { current() != null && !isPaused }
        whenever(client.hasMediaSession()).thenAnswer { loaded }
        doAnswer { statusCallbacks += it.getArgument<RemoteMediaClient.Callback>(0) }
            .whenever(client)
            .registerCallback(any<RemoteMediaClient.Callback>())
        whenever(client.load(any<MediaLoadRequestData>())).thenAnswer { inv ->
            load(inv.getArgument(0))
            pending()
        }
        whenever(client.queueInsertItems(any<Array<MediaQueueItem>>(), any<Int>(), anyOrNull<JSONObject>())).thenAnswer { inv ->
            insert(inv.getArgument(0))
            pending()
        }
        whenever(client.queueRemoveItems(any<IntArray>(), anyOrNull<JSONObject>())).thenAnswer { inv ->
            remove(inv.getArgument(0))
            pending()
        }
        whenever(client.queueJumpToItem(any<Int>(), any<Long>(), anyOrNull<JSONObject>())).thenAnswer { inv ->
            jump(inv.getArgument(0))
            pending(EDIT_MS + 20)
        }
        whenever(client.queueUpdateItems(any<Array<MediaQueueItem>>(), anyOrNull<JSONObject>())).thenAnswer { inv ->
            update(inv.getArgument(0))
            pending()
        }
        whenever(client.play()).thenAnswer {
            setPaused(false)
            pending(EDIT_MS + 20)
        }
        whenever(client.pause()).thenAnswer {
            setPaused(true)
            pending(EDIT_MS + 20)
        }
    }

    /** The songs it was told to pause on. */
    fun pausesOn(): List<String> = queue.filter { !it.autoplay }.map { it.track }

    fun currentTrack(): String? = current()?.track

    fun upcomingTracks(): List<String> {
        val i = queue.indexOfFirst { it.id == currentId }
        return if (i < 0) emptyList() else queue.drop(i + 1).map { it.track }
    }

    /** The playing song ends: the speaker moves to the next item, or stops at the end of its queue. */
    fun finishSong() {
        val i = queue.indexOfFirst { it.id == currentId }
        if (i in 0 until queue.size - 1) {
            reach(queue[i + 1])
            log("${if (isPaused) "pauses on" else "plays"} ${current()?.track} (the last one ended)")
            publish(queueChanged = false)
        } else {
            queue.clear()
            currentId = 0
            log("queue ran out, stops")
            publish(queueChanged = true)
        }
    }

    fun drainLog(): List<String> = pendingLog.toList().also { pendingLog.clear() }

    private fun current(): Entry? = queue.firstOrNull { it.id == currentId }

    /** Only the playing item and the next one, as the tester's speaker reported. */
    private fun described(): List<MediaQueueItem> {
        val i = queue.indexOfFirst { it.id == currentId }
        if (i < 0) return emptyList()
        return queue.subList(i, minOf(queue.size, i + 2)).map { it.queueItem }
    }

    private fun heard(media: MediaInfo): MediaInfo = media.also { if (!reportsLength) it.writer.setStreamDuration(MediaInfo.UNKNOWN_DURATION) }

    private fun playerState(): Int =
        when {
            current() == null -> MediaStatus.PLAYER_STATE_IDLE
            isPaused -> MediaStatus.PLAYER_STATE_PAUSED
            else -> MediaStatus.PLAYER_STATE_PLAYING
        }

    private fun log(what: String) {
        pendingLog += what
    }

    /** Commands are applied in the order they arrive, each after its delay. */
    private fun schedule(
        delayMs: Long,
        apply: () -> Unit,
    ) {
        val at = maxOf(SystemClock.uptimeMillis() + delayMs, busyUntil + 1)
        busyUntil = at
        main.postAtTime(apply, at)
    }

    private fun load(request: MediaLoadRequestData) {
        val data = request.queueData!!
        val media = data.items!!.map { heard(it.media!!) }
        val start = data.startIndex
        log("gets a load of ${media.size} songs")
        schedule(LOAD_MS) {
            queue.clear()
            media.forEach { queue += Entry(nextItemId++, it) }
            reach(queue[start])
            loaded = true
            log("loaded, plays ${current()?.track}, holds ${queue.size}")
            publish(queueChanged = true)
        }
    }

    private fun insert(items: Array<MediaQueueItem>) {
        if (removalsOnTheirWay > 0) {
            droppedInserts += items.size
            log("DROPS an insert of ${items.size} songs sent behind a removal")
            return
        }
        val media = items.map { heard(it.media!!) }
        log("gets an insert of ${media.size} songs")
        schedule(EDIT_MS) {
            media.forEach { queue += Entry(nextItemId++, it) }
            log("inserted ${media.size}, holds ${queue.size}")
            publish(queueChanged = true)
        }
    }

    private fun remove(ids: IntArray) {
        removalsOnTheirWay++
        log("gets a removal of ${ids.size} songs")
        schedule(EDIT_MS) {
            removalsOnTheirWay--
            queue.removeAll { it.id in ids }
            log("removed ${ids.size}, holds ${queue.size}")
            publish(queueChanged = true)
        }
    }

    private fun reach(entry: Entry) {
        currentId = entry.id
        isPaused = !entry.autoplay
    }

    /** Items are replaced whole, but keep their place and their ID. */
    private fun update(items: Array<MediaQueueItem>) {
        items.forEach { item ->
            log("gets autoplay=${item.autoplay} for ${item.media?.contentId}")
            schedule(EDIT_MS) {
                queue.firstOrNull { it.id == item.itemId }?.autoplay = item.autoplay
                publish(queueChanged = true)
            }
        }
    }

    private fun setPaused(paused: Boolean) {
        log(if (paused) "gets a pause" else "gets a play")
        schedule(EDIT_MS) {
            isPaused = paused
            publish(queueChanged = false)
        }
    }

    private fun jump(id: Int) {
        log("gets a jump")
        schedule(EDIT_MS) {
            queue.firstOrNull { it.id == id }?.let {
                reach(it)
                log("jumped, ${if (isPaused) "pauses on" else "plays"} ${current()?.track}")
                publish(queueChanged = false)
            }
        }
    }

    private fun publish(queueChanged: Boolean) {
        if (queueChanged) queueCallbacks.toList().forEach { it.mediaQueueChanged() }
        statusCallbacks.toList().forEach { it.onStatusUpdated() }
    }

    private companion object {
        const val LOAD_MS = 500L
        const val EDIT_MS = 150L
    }
}
