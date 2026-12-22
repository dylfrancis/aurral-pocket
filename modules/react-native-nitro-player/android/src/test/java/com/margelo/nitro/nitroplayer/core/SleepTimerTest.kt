package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.RepeatMode
import com.margelo.nitro.nitroplayer.TrackPlayerState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.LooperMode
import java.time.Duration

/** One stop for someone falling asleep: at a time, faded out, or at a song's end with the next one waiting. */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class SleepTimerTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private lateinit var player: ExoPlayer
    private lateinit var core: TrackPlayerCore

    /** What the app hears, in order: songs, "sleep", and pauses and stops with their reason. */
    private val heard = ArrayList<String>()

    @After
    fun tearDown() {
        if (::player.isInitialized) player.release()
        forgetEngineStubs()
    }

    private fun play(
        vararg songs: String,
        converted: Boolean = false,
        start: Int = 0,
    ) {
        player = fakeNetworkPlayer(app, FakeServerStreams { 200_000L })
        core = engineCore(app, player)
        core.addOnChangeTrackListener { track, _ -> heard += track.id }
        core.addOnSleepTimerEndListener { heard += "sleep" }
        core.addOnPlaybackStateChangeListener { state, reason ->
            if (state == TrackPlayerState.PAUSED || state == TrackPlayerState.STOPPED) heard += "$state/$reason"
        }
        core.currentPlaylistId = "pl"
        val payload = if (converted) mapOf("pocketSeeksByTimeOffset" to true) else null
        core.currentTracks = songs.map { song(it, payload = payload) }
        core.rebuildQueueAndPlayFromIndex(start)
        core.playOnQueue()
        waitUntil { player.isPlaying }
        heard.clear()
    }

    private fun waitUntil(condition: () -> Boolean) = runMainLooperUntilOrFail(app, condition) { "heard: $heard" }

    /** Long enough for anything still wrongly playing to show it. */
    private fun settle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))

    private fun pass(seconds: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(seconds))

    private fun sleepIn(seconds: Long) = core.setSleepStopOnQueue(SleepStop.At(SystemClock.elapsedRealtime() + seconds * 1000), 10_000)

    private fun assertWaitsAtTheStartOf(song: String) {
        settle()
        assertFalse("still playing", player.playWhenReady)
        assertEquals(song, core.extractTrackId(player.currentMediaItem!!.mediaId))
        assertEquals("at its start", 0L, core.trackPositionMs())
        assertNull("the timer is used once", core.sleepStop)
        assertEquals("the app hears once", 1, heard.count { it == "sleep" })
        assertFalse("a pause without a reason reads as the end of the queue: $heard", "PAUSED/null" in heard)
    }

    @Test
    fun endOfSongStopsWithTheNextSongWaiting() {
        play("a", "b", "c")
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("b")
        assertEquals("b", heard.last { it.length == 1 })

        core.playOnQueue()
        waitUntil { heard.lastOrNull() == "c" }
        assertTrue("it plays on past the next song's end", player.playWhenReady)
    }

    @Test
    fun endOfSongFollowsASkip() {
        play("a", "b", "c")
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        core.skipToNextOnQueue()
        waitUntil { player.isPlaying && "b" in heard }
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("c")
    }

    @Test
    fun aNamedSongIsTheOneItStopsAfter() {
        play("a", "b", "c")
        core.setSleepStopOnQueue(SleepStop.TrackEnd("b"))
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("c")
    }

    @Test
    fun endOfSongEndsRepeatOneAtTheSongsEnd() {
        play("a", "b")
        core.setRepeatModeOnQueue(RepeatMode.TRACK)
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("a")
    }

    @Test
    fun theQueuesLastSongEndsTheQueue() {
        play("a", "b", start = 1)
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        waitUntil { "sleep" in heard }
        settle()
        assertTrue("the app is told the queue is over, after the timer: $heard", heard.indexOf("STOPPED/END") > heard.indexOf("sleep"))
        assertFalse(player.playWhenReady)
    }

    @Test
    fun aRepeatedQueueWaitsAtItsFirstSong() {
        play("a")
        core.setRepeatModeOnQueue(RepeatMode.PLAYLIST)
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("a")
    }

    @Test
    fun aConvertedSongStopsAtItsEndToo() {
        play("a", "b", converted = true)
        core.setSleepStopOnQueue(SleepStop.CurrentTrackEnd)
        waitUntil { "sleep" in heard }
        assertWaitsAtTheStartOf("b")
    }

    @Test
    fun aTimeFadesOutThenPausesInPlace() {
        play("a", "b")
        core.setVolumeOnQueue(80.0)
        sleepIn(60)
        pass(49)
        assertEquals("full volume until the last 10 seconds", 0.8f, player.volume, 0.001f)
        pass(6)
        assertEquals("a quarter of it halfway down", 0.2f, player.volume, 0.02f)
        assertTrue(player.playWhenReady)

        pass(6)
        assertFalse(player.playWhenReady)
        assertEquals("sleep", heard.first())
        assertEquals("the song stays", "a", core.extractTrackId(player.currentMediaItem!!.mediaId))
        assertEquals("the next play is at full volume", 0.8f, player.volume, 0.001f)
        assertNull(core.sleepStop)
    }

    @Test
    fun turnedOffDuringTheFadeItPlaysOnAtFullVolume() {
        play("a", "b")
        sleepIn(12)
        pass(8)
        assertTrue(player.volume < 1f)
        core.setSleepStopOnQueue(null)
        assertEquals(1f, player.volume, 0f)
        pass(10)
        assertTrue(player.playWhenReady)
        assertFalse("sleep" in heard)
    }

    @Test
    fun aTimeThatPassesWhilePausedLeavesTheNextPlayAlone() {
        play("a", "b")
        sleepIn(60)
        core.pauseOnQueue()
        pass(61)
        assertTrue("sleep" in heard)
        core.playOnQueue()
        waitUntil { player.isPlaying }
        pass(5)
        assertTrue(player.playWhenReady)
        assertEquals(Player.STATE_READY, player.playbackState)
    }
}
