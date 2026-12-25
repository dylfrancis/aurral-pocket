package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.TrackPlayerState
import com.margelo.nitro.nitroplayer.media.AuthAwareHttpDataSourceFactory
import com.margelo.nitro.nitroplayer.media.ExoPlayerBuilder
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.LooperMode
import org.robolectric.shadows.ShadowNetworkCapabilities
import java.io.File
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap

/**
 * Songs streamed from a server that stops answering: a dead zone, a restart, a limit on requests. The player is the
 * one the app builds, and the server is a local one. Waits run on Robolectric's clock.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class ServerAwayTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val server = MockWebServer()
    private val tries = ConcurrentHashMap<String, Int>()
    private val shownSongs = ArrayList<String>()
    private val states = ArrayList<Pair<TrackPlayerState, Reason?>>()

    /** The songs shown by the time one was heard. Robolectric can play a whole song between two looks at the player. */
    private var shownWhenHeard: List<String>? = null
    private lateinit var player: ExoPlayer
    private lateinit var core: TrackPlayerCore

    /** What the server answers: the song asked for, and which request for it this is, from 1. */
    @Volatile private var answer: (song: String, request: Int) -> MockResponse = { _, _ -> audio() }

    @Before
    fun setUp() {
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val song = request.path!!.substringAfterLast('/')
                    return answer(song, tries.merge(song, 1, Int::plus)!!)
                }
            }
        server.start()
        setNetworkValidated(true)
    }

    @After
    fun tearDown() {
        if (::player.isInitialized) player.release()
        server.shutdown()
        AuthAwareHttpDataSourceFactory.clear()
        forgetEngineStubs()
    }

    private fun setNetworkValidated(validated: Boolean) {
        val manager = app.getSystemService(ConnectivityManager::class.java)
        val capabilities = ShadowNetworkCapabilities.newInstance()
        if (validated) shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        shadowOf(manager).setNetworkCapabilities(manager.activeNetwork, capabilities)
    }

    private fun load(vararg songs: TrackItem) {
        player = ExoPlayerBuilder.build(app)
        core = engineCore(app, player)
        core.addOnChangeTrackListener { track, _ -> shownSongs += track.id }
        core.addOnPlaybackStateChangeListener { state, reason -> states += state to reason }
        player.addListener(
            object : Player.Listener {
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (isPlaying && shownWhenHeard == null) shownWhenHeard = shownSongs.toList()
                }
            },
        )
        core.currentPlaylistId = "pl"
        core.currentTracks = songs.toList()
        core.rebuildQueueAndPlayFromIndex(0)
    }

    private fun play(vararg songs: TrackItem) {
        load(*songs)
        core.playOnQueue()
    }

    private fun streamed(
        id: String,
        payload: Map<String, Any?>? = null,
    ) = song(id, url = server.url("/stream/$id").toString(), durationSeconds = SONG_SECONDS.toDouble(), payload = payload)

    private fun onThePhone(id: String): TrackItem {
        val file = File(app.cacheDir, "$id.wav").apply { writeBytes(WAV) }
        return song(id, url = file.path, durationSeconds = SONG_SECONDS.toDouble())
    }

    private fun audio() = MockResponse().setHeader("Content-Type", "audio/wav").setBody(Buffer().write(WAV))

    private fun status(code: Int) = MockResponse().setResponseCode(code)

    private fun dropped() = MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)

    private fun toldOfAnError() = (TrackPlayerState.STOPPED to Reason.ERROR) in states

    /** Moves the player's clock on, half a second at a time. */
    private fun letPass(time: Duration) =
        repeat((time.toMillis() / 500).toInt()) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500))
            // The clock would outrun the player's own thread, and the requests, which take real time
            shadowOf(player.playbackLooper).idle()
            Thread.sleep(3)
        }

    private fun waitUntil(
        limit: Duration = Duration.ofMinutes(5),
        condition: () -> Boolean,
    ) {
        repeat((limit.toMillis() / 500).toInt()) {
            if (condition()) return
            letPass(Duration.ofMillis(500))
        }
        throw AssertionError("timed out\nrequests: $tries\nsongs shown: $shownSongs\nstates: $states\nengine log:\n" + engineLog(app).joinToString("\n"))
    }

    @Test
    fun aSongPlaysOnceItsServerIsBack() {
        answer = { _, request ->
            when (request) {
                in 1..4 -> status(429)
                in 5..8 -> status(503)
                in 9..12 -> dropped()
                else -> audio()
            }
        }
        play(streamed("a"), streamed("b"))

        waitUntil { shownWhenHeard != null }

        assertEquals("the queue keeps its place", listOf("a"), shownWhenHeard)
        assertTrue("no error reached the app or the car: $states", !toldOfAnError())
    }

    @Test
    fun aSongOnThePhoneComingUpPlaysInstead() {
        answer = { _, _ -> status(503) }
        play(streamed("a"), streamed("b"), onThePhone("c"))

        waitUntil { shownWhenHeard != null }

        assertEquals(listOf("a", "b", "c"), shownWhenHeard)
    }

    @Test
    fun aPausedSongKeepsItsPlace() {
        answer = { _, request -> if (request <= 8) status(503) else audio() }
        load(streamed("a"), onThePhone("b"))

        waitUntil { player.playbackState == Player.STATE_READY }

        assertEquals(listOf("a"), shownSongs)
        assertTrue("no error reached the app: $states", !toldOfAnError())
    }

    @Test
    fun aServerThatStaysAwayPausesTheQueueWhereItIs() {
        answer = { _, _ -> status(503) }
        play(streamed("a"), streamed("b"))

        waitUntil(Duration.ofMinutes(15)) { toldOfAnError() }
        letPass(Duration.ofSeconds(5))
        assertEquals("a car keeps its play button: no error", null, player.playerError)
        assertEquals(TrackPlayerState.PAUSED, states.last().first)

        playsTheSameSong()
    }

    @Test
    fun aServerThatStaysAwayFromAPausedSongIsLeftAlone() {
        answer = { _, _ -> status(503) }
        load(streamed("a"), streamed("b"))

        waitUntil(Duration.ofMinutes(15)) { toldOfAnError() }
        val asked = tries.getValue("a")
        letPass(Duration.ofMinutes(1))
        assertEquals("nothing more is asked for", asked, tries.getValue("a"))
        assertEquals(null, player.playerError)

        playsTheSameSong()
    }

    private fun playsTheSameSong() {
        answer = { _, _ -> audio() }
        core.playOnQueue()
        waitUntil { shownWhenHeard != null }
        assertEquals(listOf("a"), shownWhenHeard)
    }

    @Test
    fun aTapOnPlayStartsTheWaitOver() {
        answer = { _, _ -> status(503) }
        play(streamed("a"), streamed("b"))

        letPass(Duration.ofMinutes(8))
        core.pauseOnQueue()
        letPass(Duration.ofSeconds(1))
        core.playOnQueue()
        letPass(Duration.ofMinutes(8))
        answer = { _, _ -> audio() }
        waitUntil { shownWhenHeard != null }

        assertEquals(listOf("a"), shownWhenHeard)
        assertTrue("no error reached the app or the car: $states", !toldOfAnError())
    }

    @Test
    fun aSongTheServerDoesNotHaveIsPassedOver() {
        answer = { song, _ -> if (song == "a") status(404) else audio() }
        play(streamed("a"), streamed("b"))

        waitUntil { shownWhenHeard != null }

        assertEquals(listOf("a", "b"), shownWhenHeard)
    }

    @Test
    fun aSongTheAppHasAnotherSourceForIsLeftToIt() {
        answer = { song, _ -> if (song == "a") status(404) else audio() }
        play(streamed("a", payload = mapOf("pocketFailsToApp" to true)), streamed("b"))

        waitUntil { toldOfAnError() }
        letPass(Duration.ofSeconds(5))

        assertEquals(listOf("a"), shownSongs)
    }

    @Test
    fun aServerFailingSongAfterSongIsWaitedForAtTheThird() {
        answer = { song, request -> if (song == "c" && request > 8) audio() else status(500) }
        play(streamed("a"), streamed("b"), streamed("c"), streamed("d"))

        waitUntil { shownWhenHeard != null }

        assertEquals(listOf("a", "b", "c"), shownWhenHeard)
    }

    @Test
    fun withNoInternetTheAppIsToldAtOnce() {
        setNetworkValidated(false)
        answer = { _, _ -> dropped() }
        play(streamed("a"), streamed("b"))

        waitUntil { toldOfAnError() }

        assertEquals("the song waits for the network", listOf("a"), shownSongs)
    }

    private companion object {
        const val SONG_SECONDS = 30
        const val SAMPLE_RATE = 8_000

        /** Silence: 16-bit mono PCM in a WAV file. */
        val WAV: ByteArray =
            Buffer()
                .apply {
                    val dataBytes = SONG_SECONDS * SAMPLE_RATE * 2
                    writeUtf8("RIFF").writeIntLe(36 + dataBytes).writeUtf8("WAVEfmt ").writeIntLe(16)
                    writeShortLe(1).writeShortLe(1).writeIntLe(SAMPLE_RATE).writeIntLe(SAMPLE_RATE * 2)
                    writeShortLe(2).writeShortLe(16).writeUtf8("data").writeIntLe(dataBytes)
                    write(ByteArray(dataBytes))
                }.readByteArray()
    }
}
