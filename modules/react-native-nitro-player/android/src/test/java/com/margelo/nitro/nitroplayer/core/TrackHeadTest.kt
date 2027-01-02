package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.DataSpec
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.test.utils.FakeRenderer
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.Reason
import com.margelo.nitro.nitroplayer.TrackPlayerState
import com.margelo.nitro.nitroplayer.media.AuthAwareHttpDataSourceFactory
import com.margelo.nitro.nitroplayer.media.HeadDataSource
import com.margelo.nitro.nitroplayer.media.StaleHeadException
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.LooperMode
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArrayList

/**
 * The app keeps the first seconds of songs and names them in `extraPayload.pocketHead`: the engine starts from them and
 * reads the rest from the server, here a local one.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class TrackHeadTest {
    @get:Rule val folder = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val server = MockWebServer()
    private val ranges = CopyOnWriteArrayList<String?>()

    /** A 60 s WAV, its samples counting up so no two parts are alike. */
    private val song = wav(seconds = 60) { it }

    @Volatile private var served = song

    @Volatile private var changedAt = KEPT
    private lateinit var head: File
    private lateinit var player: ExoPlayer
    private lateinit var core: TrackPlayerCore

    @Before
    fun setUp() {
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    ranges += request.getHeader("Range")
                    return part(request.getHeader("Range"))
                }
            }
        server.start()
        head = folder.newFile("a_head_original.wav").apply { writeBytes(song.copyOf(HEAD_BYTES)) }
        val sources = HeadDataSource.Factory(AuthAwareHttpDataSourceFactory())
        player =
            TestExoPlayerBuilder(app)
                .setRenderers(FakeRenderer(C.TRACK_TYPE_AUDIO))
                .setMediaSourceFactory(DefaultMediaSourceFactory(sources).setLoadErrorHandlingPolicy(LoadErrorPolicy(app)))
                .build()
        core = engineCore(app, player)
        core.currentPlaylistId = "pl"
    }

    @After
    fun tearDown() {
        player.release()
        server.shutdown()
        HeadDataSource.clear()
        AuthAwareHttpDataSourceFactory.clear()
        forgetEngineStubs()
    }

    /** What Aurral answers: the part asked for, or the whole file. */
    private fun part(range: String?): MockResponse {
        val bytes = served
        val response = MockResponse().setHeader("Last-Modified", changedAt)
        val (from, to) = range?.let { Regex("bytes=(\\d+)-(\\d*)").find(it)!!.destructured } ?: return response.setBody(Buffer().write(bytes))
        val last = to.toIntOrNull() ?: (bytes.size - 1)
        return response
            .setResponseCode(206)
            .setHeader("Content-Range", "bytes $from-$last/${bytes.size}")
            .setBody(Buffer().write(bytes, from.toInt(), last + 1 - from.toInt()))
    }

    private fun songWithHead() =
        song(
            "a",
            url = server.url("/stream/a").toString(),
            durationSeconds = 60.0,
            payload =
                mapOf(
                    "pocketHead" to
                        mapOf(
                            "path" to head.path,
                            "bytes" to HEAD_BYTES.toDouble(),
                            "totalBytes" to song.size.toDouble(),
                            "since" to KEPT_MS.toDouble(),
                        ),
                ),
        )

    /** Reads the song on from [position], as ExoPlayer does. */
    private fun read(position: Long = 0): ByteArray {
        val source = HeadDataSource.Factory(AuthAwareHttpDataSourceFactory()).createDataSource()
        val all = Buffer()
        try {
            source.open(DataSpec.Builder().setUri(Uri.parse(server.url("/stream/a").toString())).setPosition(position).build())
            val chunk = ByteArray(8192)
            while (true) {
                val count = source.read(chunk, 0, chunk.size)
                if (count == C.RESULT_END_OF_INPUT) break
                all.write(chunk, 0, count)
            }
        } finally {
            source.close()
        }
        return all.readByteArray()
    }

    @Test
    fun aSongReadsFromItsHeadAndOnlyTheRestFromTheServer() {
        registerTrackHeaders(songWithHead(), server.url("/stream/a").toString())

        assertArrayEquals(song, read())
        assertEquals(listOf("bytes=$HEAD_BYTES-"), ranges)
    }

    @Test
    fun aSeekPastTheHeadAsksTheServerFromThere() {
        registerTrackHeaders(songWithHead(), server.url("/stream/a").toString())

        assertArrayEquals(song.copyOfRange(500_000, song.size), read(position = 500_000))
        assertEquals(listOf("bytes=500000-"), ranges)
    }

    @Test
    fun aCopyTheServerMadeAgainCarriesTheSongOn() {
        changedAt = LATER
        registerTrackHeaders(songWithHead(), server.url("/stream/a").toString())

        assertArrayEquals(song, read())
        assertEquals("its start is compared", listOf("bytes=$HEAD_BYTES-", "bytes=0-${HEAD_BYTES - 1}"), ranges)

        ranges.clear()
        assertArrayEquals(song, read())
        assertEquals("but once", listOf("bytes=$HEAD_BYTES-"), ranges)
    }

    @Test
    fun aFileThatChangedIsNeverReadOnFromTheOldOnesHead() {
        served = wav(seconds = 60) { it + 1 }
        changedAt = LATER
        registerTrackHeaders(songWithHead(), server.url("/stream/a").toString())

        assertThrows(StaleHeadException::class.java) { read() }
        assertFalse("the app finds its head gone", head.exists())
        assertArrayEquals(served, read())
    }

    @Test
    fun aHeadTheSystemDeletedLeavesTheSongToTheServer() {
        registerTrackHeaders(songWithHead(), server.url("/stream/a").toString())
        head.delete()

        assertArrayEquals(song, read())
        assertEquals(listOf<String?>(null), ranges)
    }

    @Test
    fun aSongWhoseFileChangedPlaysOnWithoutAStop() {
        served = wav(seconds = 60) { it + 1 }
        changedAt = LATER
        val states = ArrayList<Pair<TrackPlayerState, Reason?>>()
        core.addOnPlaybackStateChangeListener { state, reason -> states += state to reason }
        core.currentTracks = listOf(songWithHead())
        core.rebuildQueueAndPlayFromIndex(0)
        core.playOnQueue()

        runMainLooperUntilOrFail(app, { player.currentPosition > 20_000 }) { "ranges: $ranges\nstates: $states" }

        assertFalse("the app hears of no error", states.any { it.second == Reason.ERROR })
        assertTrue("the new file is read from its start: $ranges", ranges.contains(null))
    }

    private companion object {
        const val KEPT = "Fri, 18 Dec 2026 10:00:00 GMT"
        const val KEPT_MS = 1_797_588_000_000L
        const val LATER = "Sat, 19 Dec 2026 10:00:00 GMT"
        const val SAMPLE_RATE = 8_000

        /** 10 s and the WAV's own header. */
        const val HEAD_BYTES = 44 + 10 * SAMPLE_RATE * 2

        fun wav(
            seconds: Int,
            sample: (Int) -> Int,
        ): ByteArray {
            val size = seconds * SAMPLE_RATE * 2
            val bytes = ByteBuffer.allocate(44 + size).order(ByteOrder.LITTLE_ENDIAN)
            bytes.put("RIFF".toByteArray()).putInt(36 + size).put("WAVEfmt ".toByteArray()).putInt(16)
            bytes.putShort(1).putShort(1).putInt(SAMPLE_RATE).putInt(SAMPLE_RATE * 2).putShort(2).putShort(16)
            bytes.put("data".toByteArray()).putInt(size)
            repeat(seconds * SAMPLE_RATE) { bytes.putShort(sample(it).toShort()) }
            return bytes.array()
        }
    }
}
