package com.margelo.nitro.nitroplayer.core

import android.app.Application
import androidx.media3.test.utils.robolectric.RobolectricUtil.runMainLooperUntil
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.LooperMode

@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
class AudioPathTest {
    @Test
    fun reportsPlayerGainWithoutInventingAnOutputWhenNoRealSinkExists() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        val player = fakeNetworkPlayer(app, FakeServerStreams { 200_000L })
        try {
            val core = engineCore(app, player)
            core.currentPlaylistId = "pl"
            core.currentTracks = listOf(song("a"))
            core.rebuildQueueAndPlayFromIndex(0)
            runMainLooperUntil { player.currentMediaItem != null }
            player.volume = 0.5f
            val path = requireNotNull(core.audioPathSnapshot())
            assertEquals("a", path.entryId)
            assertEquals(0.5, path.playerVolume, 0.0)
            assertEquals(0.0, path.sampleRate, 0.0)
            assertEquals("", path.device)
            core.isCastingField = true
            assertNull(core.audioPathSnapshot())
        } finally {
            player.release()
            forgetEngineStubs()
        }
    }
}
