package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.net.Uri
import androidx.media3.datasource.DataSpec
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.test.utils.robolectric.RobolectricUtil.runMainLooperUntil
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.media.AuthAwareHttpDataSourceFactory
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.LooperMode

/**
 * The app sends each track's request headers in `extraPayload.headers` (a session token, Cloudflare Access) and its
 * cover's in `extraPayload.artworkHeaders`, since the cover can live on another host. Requests go out through the
 * engine's HTTP data source, here to a local server.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class TrackHeadersTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val server = MockWebServer()
    private lateinit var player: ExoPlayer
    private lateinit var core: TrackPlayerCore

    @Before
    fun setUp() {
        server.start()
        player = fakeNetworkPlayer(app, FakeServerStreams { 200_000L })
        core = engineCore(app, player)
        core.currentPlaylistId = "pl"
    }

    @After
    fun tearDown() {
        player.release()
        server.shutdown()
        AuthAwareHttpDataSourceFactory.clear()
        forgetEngineStubs()
    }

    private fun url(path: String) = server.url(path).toString()

    private fun songWithHeaders(
        id: String,
        headers: Map<String, String>?,
        artworkHeaders: Map<String, String>? = null,
    ) = song(
        id,
        url = url("/stream/$id"),
        artwork = url("/cover/$id"),
        payload = mapOf("headers" to headers, "artworkHeaders" to artworkHeaders),
    )

    /** One request through the engine's HTTP data source, as ExoPlayer or the artwork loader makes it. */
    private fun request(url: String): RecordedRequest {
        server.enqueue(MockResponse().setBody("audio"))
        AuthAwareHttpDataSourceFactory().createDataSource().apply {
            open(DataSpec(Uri.parse(url)))
            close()
        }
        return server.takeRequest()
    }

    private fun startQueue(vararg songs: com.margelo.nitro.nitroplayer.TrackItem) {
        core.currentTracks = songs.toList()
        core.rebuildQueueAndPlayFromIndex(0)
        runMainLooperUntil { player.currentMediaItem != null }
    }

    @Test
    fun streamAndCoverRequestsCarryTheirOwnHeaders() {
        startQueue(
            songWithHeaders(
                "a",
                headers = mapOf("Authorization" to "Bearer stream", "CF-Access-Client-Id" to "client"),
                artworkHeaders = mapOf("Authorization" to "Bearer cover"),
            ),
        )

        val stream = request(url("/stream/a"))
        assertEquals("Bearer stream", stream.getHeader("Authorization"))
        assertEquals("client", stream.getHeader("CF-Access-Client-Id"))

        val cover = request(url("/cover/a"))
        assertEquals("Bearer cover", cover.getHeader("Authorization"))
        assertNull("the stream's headers stay off the cover's host", cover.getHeader("CF-Access-Client-Id"))
    }

    @Test
    fun anUpdateToAQueuedSongsHeadersReachesItsRequests() {
        startQueue(songWithHeaders("a", mapOf("Authorization" to "Bearer old")), songWithHeaders("b", mapOf("Authorization" to "Bearer old")))

        // A new session: same addresses, new token. "b" stays queued as built, so only the update can change it.
        core.updateTracksOnQueue(listOf(songWithHeaders("b", mapOf("Authorization" to "Bearer new"))))
        assertEquals("Bearer new", request(url("/stream/b")).getHeader("Authorization"))

        // Signed out of the access proxy: headers the app no longer sends stop going out
        core.updateTracksOnQueue(listOf(songWithHeaders("b", headers = null)))
        assertNull(request(url("/stream/b")).getHeader("Authorization"))
    }
}
