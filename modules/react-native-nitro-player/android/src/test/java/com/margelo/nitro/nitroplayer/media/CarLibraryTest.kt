package com.margelo.nitro.nitroplayer.media

import android.app.Application
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import com.margelo.nitro.nitroplayer.core.FakeServerStreams
import com.margelo.nitro.nitroplayer.core.engineCore
import com.margelo.nitro.nitroplayer.core.fakeNetworkPlayer
import com.margelo.nitro.nitroplayer.core.forgetEngineStubs
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.never
import org.mockito.Mockito.spy
import org.mockito.Mockito.verify
import org.mockito.kotlin.whenever
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.LooperMode

/**
 * What Android Auto hears when the engine's playlists change. Every change of the root has it look through the whole
 * library again, and an app can make playlists while it's being looked through.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class CarLibraryTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private lateinit var player: ExoPlayer
    private lateinit var service: NitroPlayerMediaBrowserService

    @Before
    fun setUp() {
        player = fakeNetworkPlayer(app, FakeServerStreams { 200_000L })
        engineCore(app, player)
        service = spy(Robolectric.buildService(NitroPlayerMediaBrowserService::class.java).create().get())
    }

    @After
    fun tearDown() {
        player.release()
        forgetEngineStubs()
    }

    private fun publish(vararg rootItems: MediaItem) {
        whenever(MediaLibraryManager.getInstance(app).getMediaLibrary()).thenReturn(MediaLibrary(LayoutType.LIST, rootItems.toList()))
    }

    @Test
    fun aRootOfFoldersStaysAsItIsWhenPlaylistsChange() {
        publish(MediaItem("library", "Library"), MediaItem("made-for-you", "Made for You"))

        service.onPlaylistsUpdated()

        verify(service, never()).notifyChildrenChanged("root")
    }

    @Test
    fun aRootThatListsAPlaylistIsReadAgain() {
        publish(MediaItem("library", "Library"), MediaItem("drive", "Drive", mediaType = MediaType.PLAYLIST, playlistId = "pl"))

        service.onPlaylistsUpdated()

        verify(service).notifyChildrenChanged("root")
    }

    @Test
    fun theEnginesOwnListOfPlaylistsIsReadAgain() {
        service.onPlaylistsUpdated()

        verify(service).notifyChildrenChanged("root")
    }
}
