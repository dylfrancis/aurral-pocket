package com.margelo.nitro.nitroplayer.media

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.test.core.app.ApplicationProvider
import java.io.File
import java.io.FileNotFoundException
import java.security.MessageDigest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

/**
 * The covers SystemUI and Android Auto read from the app. They decode the file themselves, and a color profile
 * Android can't match crashes SystemUI, so every cover has to reach them in plain sRGB.
 * Native graphics decode and encode with Android's own code; Robolectric's default makes images up.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ArtworkProviderTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val server = MockWebServer()

    @Before
    fun setUp() = server.start()

    @After
    fun tearDown() = server.shutdown()

    private fun fixture(name: String): ByteArray = javaClass.getResourceAsStream("/covers/$name")!!.readBytes()

    private fun coverUrl(): String = server.url("/cover").toString()

    /** What another app reads when the server's cover is [cover]. */
    private fun shared(cover: ByteArray): ByteArray {
        server.enqueue(MockResponse().setBody(Buffer().write(cover)))
        val uri = NitroArtworkProvider.shareableUri(app, coverUrl())!!
        return app.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
    }

    private fun decoded(bytes: ByteArray): Bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)

    /** Profile curves stored as a table, the kind Android can't match, are tagged `curv` in the file. */
    private fun hasCurveTables(bytes: ByteArray): Boolean = String(bytes, Charsets.ISO_8859_1).contains("curv")

    /** table-profile.jpg stores 60, 160, 90 under a wide profile. LittleCMS makes that 0, 161, 85 in sRGB. */
    private fun assertRedrawn(bytes: ByteArray) {
        assertFalse(hasCurveTables(bytes))
        val color = decoded(bytes).getPixel(16, 16)
        assertEquals(0f, Color.red(color).toFloat(), 6f)
        assertEquals(161f, Color.green(color).toFloat(), 6f)
        assertEquals(85f, Color.blue(color).toFloat(), 6f)
    }

    @Test
    fun aCoverWithAProfileAndroidCantMatchIsSharedInSrgb() {
        assertRedrawn(shared(fixture("table-profile.jpg")))
    }

    @Test
    fun aCoverAnEarlierVersionKeptAsSentIsFetchedAgain() {
        val name = MessageDigest.getInstance("SHA-256").digest(coverUrl().toByteArray()).joinToString("") { "%02x".format(it) }
        val kept = File(app.cacheDir, "nitro-artwork/$name")
        kept.parentFile!!.mkdirs()
        kept.writeBytes(fixture("table-profile.jpg"))

        assertRedrawn(shared(fixture("table-profile.jpg")))
        assertFalse(kept.exists())
    }

    @Test
    fun aTransparentCoverStaysTransparent() {
        assertEquals(0, Color.alpha(decoded(shared(fixture("transparent.png"))).getPixel(8, 8)))
    }

    @Test
    fun aCoverStoredSidewaysIsSharedUpright() {
        val upright = decoded(shared(fixture("sideways.jpg")))

        assertEquals(16 to 32, upright.width to upright.height)
    }

    @Test
    fun aCoverThatCantBeDrawnIsntShared() {
        assertThrows(FileNotFoundException::class.java) { shared("not an image".toByteArray()) }
    }
}
