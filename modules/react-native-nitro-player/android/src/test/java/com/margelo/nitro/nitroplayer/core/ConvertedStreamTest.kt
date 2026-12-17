package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.net.Uri
import android.os.Looper
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.TrackPlayerState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.LooperMode
import java.time.Duration
import java.util.Locale

/**
 * Converted streams (`extraPayload.pocketSeeksByTimeOffset`): the server sends a conversion as it makes it, with no
 * length and no byte ranges. A seek asks for a new stream that starts at the target (`timeOffset`), and a stream that
 * stops before its song's end is picked up where it stopped.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class ConvertedStreamTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val defaultLocale = Locale.getDefault()
    private lateinit var streams: FakeServerStreams
    private lateinit var player: ExoPlayer
    private lateinit var core: TrackPlayerCore
    private val shownSongs = ArrayList<String>()
    private val states = ArrayList<Pair<TrackPlayerState, Reason?>>()

    @After
    fun tearDown() {
        Locale.setDefault(defaultLocale)
        if (::player.isInitialized) player.release()
        forgetEngineStubs()
    }

    /** Plays a 200 s converted song "a", then "b", with the server's streams as long as [lengthMs] says. */
    private fun play(lengthMs: (Uri) -> Long) {
        streams = FakeServerStreams(lengthMs)
        player = fakeNetworkPlayer(app, streams)
        core = engineCore(app, player)
        core.addOnChangeTrackListener { track, _ -> shownSongs += track.id }
        core.addOnPlaybackStateChangeListener { state, reason -> states += state to reason }
        core.currentPlaylistId = "pl"
        core.currentTracks = listOf(song("a", payload = mapOf("pocketSeeksByTimeOffset" to true)), song("b"))
        core.rebuildQueueAndPlayFromIndex(0)
        core.playOnQueue()
        waitUntil { player.isPlaying }
    }

    private fun streamsOf(id: String): List<Uri> = streams.asked.filter { it.path == "/stream/$id" }

    private fun waitUntil(condition: () -> Boolean) =
        runMainLooperUntilOrFail(app, condition) { "streams asked: ${streams.asked}\nsongs shown: $shownSongs\nstates: $states" }

    @Test
    fun aRunOfSeeksAsksForOneStreamFromTheLastTarget() {
        // A comma decimal separator would make the server read the offset as garbage
        Locale.setDefault(Locale.GERMANY)
        play { 200_000L - ((timeOffset(it)?.toDouble() ?: 0.0) * 1000).toLong() }
        val seekEvents = ArrayList<Double>()
        core.addOnSeekListener { position, _ -> seekEvents += position }

        // A drag along the bar: a seek every 100 ms
        listOf(30.0, 60.0, 90.5).forEach { target ->
            core.seekOnQueue(target)
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100))
        }
        assertEquals("the bar shows each target at once", listOf(30.0, 60.0, 90.5), seekEvents)
        assertEquals("the position is the target before its stream starts", 90_500L, core.trackPositionMs())

        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(300))
        waitUntil { streamsOf("a").size == 2 && player.isPlaying }

        assertEquals(listOf(null, "90.500"), streamsOf("a").map(::timeOffset))
        val position = core.trackPositionMs()
        assertTrue("position counts from the song's start: $position", position in 90_500L..95_000L)
        assertEquals("the new stream is the same song playing on", listOf("a"), shownSongs)
    }

    @Test
    fun aCutStreamCarriesOnWhereItStopped() {
        // The first stream stops at 60 s; one asked for from a later point runs to the song's end
        play { uri -> timeOffset(uri)?.let { 200_000L - (it.toDouble() * 1000).toLong() } ?: if (uri.path == "/stream/a") 60_000L else 200_000L }

        waitUntil { shownSongs.lastOrNull() == "b" }

        assertEquals("picked up just before the cut", listOf(null, "59.500"), streamsOf("a").map(::timeOffset))
        assertEquals("the restart is no song change", listOf("a", "b"), shownSongs)
        assertTrue("no error reached the app: $states", states.none { it.second == Reason.ERROR })
    }

    @Test
    fun threeShortCutsInARowStopAndTellTheApp() {
        play { 3_000L }

        waitUntil { (TrackPlayerState.STOPPED to Reason.ERROR) in states }

        assertEquals(listOf(null, "2.500", "5.000", "7.500"), streamsOf("a").map(::timeOffset))
        assertEquals("the queue stays on the song", 0, player.currentMediaItemIndex)
        assertEquals(listOf("a"), shownSongs)
    }
}
