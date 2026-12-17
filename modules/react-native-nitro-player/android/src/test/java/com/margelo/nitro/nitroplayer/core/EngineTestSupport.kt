package com.margelo.nitro.nitroplayer.core

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DrmSessionManagerProvider
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import androidx.media3.test.utils.ExoPlayerTestRunner
import androidx.media3.test.utils.FakeMediaSource
import androidx.media3.test.utils.FakeTimeline
import androidx.media3.test.utils.TestExoPlayerBuilder
import androidx.media3.test.utils.robolectric.RobolectricUtil
import com.margelo.nitro.nitroplayer.TrackItem
import com.margelo.nitro.nitroplayer.Variant_NullType_String
import com.margelo.nitro.nitroplayer.download.DownloadManagerCore
import com.margelo.nitro.nitroplayer.media.MediaLibraryManager
import com.margelo.nitro.nitroplayer.media.NitroPlayerPlaybackService
import com.margelo.nitro.nitroplayer.playlist.PlaylistManager
import org.mockito.Mockito
import org.mockito.kotlin.any
import org.mockito.kotlin.whenever
import org.robolectric.Shadows.shadowOf
import java.io.File
import java.util.concurrent.TimeoutException

/**
 * The engine's core on Robolectric, playing through [player]. Nitro's native library isn't loaded on the JVM, so the
 * stores whose constructors load it are mocks: nothing is saved (each track plays from its own URL), and the playlist
 * and Android Auto stores are empty. The playback service never binds.
 */
internal fun engineCore(
    app: Application,
    player: Player,
): TrackPlayerCore {
    shadowOf(app).declareActionUnbindable(NitroPlayerPlaybackService.ACTION_LOCAL_BIND)
    stubSingleton(PlaylistManager::class.java, "INSTANCE")
    stubSingleton(MediaLibraryManager::class.java, "INSTANCE")
    val downloads = stubSingleton(DownloadManagerCore::class.java, "instance")
    whenever(downloads.getEffectiveUrl(any())).thenAnswer { (it.arguments[0] as TrackItem).url }
    val core =
        TrackPlayerCore::class.java
            .getDeclaredConstructor(Context::class.java)
            .apply { isAccessible = true }
            .newInstance(app)
    core.playerHandler = Handler(Looper.getMainLooper())
    core.exo = ExoPlayerCore(player)
    val listener = TrackPlayerEventListener(core)
    core.playerListener = listener
    player.addListener(listener)
    return core
}

/** A real ExoPlayer on a fake clock, with [streams] in place of the network. */
internal fun fakeNetworkPlayer(
    app: Application,
    streams: FakeServerStreams,
): ExoPlayer = TestExoPlayerBuilder(app).setMediaSourceFactory(streams).build()

/** Puts back the stores [engineCore] replaced, which Robolectric keeps from one test class to the next. */
internal fun forgetEngineStubs() {
    STUBBED_SINGLETONS.forEach { (type, field) -> type.getDeclaredField(field).apply { isAccessible = true }.set(null, null) }
}

private val STUBBED_SINGLETONS =
    listOf(
        PlaylistManager::class.java to "INSTANCE",
        MediaLibraryManager::class.java to "INSTANCE",
        DownloadManagerCore::class.java to "instance",
    )

private fun <T> stubSingleton(
    type: Class<T>,
    field: String,
): T = Mockito.mock(type).also { type.getDeclaredField(field).apply { isAccessible = true }.set(null, it) }

internal fun song(
    id: String,
    url: String = "http://server.test/stream/$id",
    durationSeconds: Double = 200.0,
    artwork: String? = null,
    payload: Map<String, Any?>? = null,
): TrackItem =
    TrackItem(
        id,
        "Song $id",
        "Artist",
        "Album",
        durationSeconds,
        url,
        artwork?.let { Variant_NullType_String.create(it) },
        payload?.let(::anyMapOf),
    )

/**
 * Stands in for the server: every stream the player opens is a fake one of [lengthMs], and [asked] lists the
 * addresses in the order the player asked for them.
 */
internal class FakeServerStreams(
    private val lengthMs: (Uri) -> Long,
) : MediaSource.Factory {
    val asked = ArrayList<Uri>()

    override fun createMediaSource(mediaItem: MediaItem): MediaSource {
        val uri = mediaItem.localConfiguration!!.uri
        asked += uri
        val window =
            FakeTimeline.TimelineWindowDefinition
                .Builder()
                .setDurationUs(lengthMs(uri) * 1000)
                .setMediaItem(mediaItem)
                .build()
        return FakeMediaSource(FakeTimeline(window), ExoPlayerTestRunner.AUDIO_FORMAT)
    }

    override fun setDrmSessionManagerProvider(drmSessionManagerProvider: DrmSessionManagerProvider): MediaSource.Factory = this

    override fun setLoadErrorHandlingPolicy(loadErrorHandlingPolicy: LoadErrorHandlingPolicy): MediaSource.Factory = this

    override fun getSupportedTypes(): IntArray = intArrayOf(C.CONTENT_TYPE_OTHER)
}

/** Where a stream asked for at [uri] starts in its song, in seconds as the server reads them: null for the start. */
internal fun timeOffset(uri: Uri): String? = uri.getQueryParameter("timeOffset")

/** The lines the engine has noted (NitroPlayerLogger.note), once its writer thread has gone quiet for 100 ms. */
internal fun engineLog(app: Application): List<String> {
    val file = File(app.cacheDir, "player-engine.log")
    var size = -1L
    var waits = 0
    while (waits++ < 20 && file.length() != size) {
        size = file.length()
        Thread.sleep(100)
    }
    return file.takeIf { it.exists() }?.readLines().orEmpty()
}

/** Runs the main looper until [condition], or fails with what [state] says and the engine's log. */
internal fun runMainLooperUntilOrFail(
    app: Application,
    condition: () -> Boolean,
    state: () -> String,
) {
    try {
        RobolectricUtil.runMainLooperUntil { condition() }
    } catch (_: TimeoutException) {
        throw AssertionError("timed out\n${state()}\nengine log:\n" + engineLog(app).joinToString("\n"))
    }
}
