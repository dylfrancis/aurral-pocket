package com.margelo.nitro.nitroplayer.media

import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import com.google.android.gms.cast.MediaInfo
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The app names a Cast item's content type, and a cover the speaker can reach, after its URL: `#type=…&art=…`
 * (lib/player/cast.ts). Aurral's stream paths have no extension to go by.
 */
@RunWith(RobolectricTestRunner::class)
class NitroMediaItemConverterTest {
    private fun castItem(
        url: String,
        durationMs: Long? = null,
    ) = NitroMediaItemConverter().toMediaQueueItem(
        MediaItem
            .Builder()
            .setMediaId("pl:a")
            .setUri(url)
            .setMediaMetadata(
                MediaMetadata
                    .Builder()
                    .setTitle("Song a")
                    .setArtworkUri(android.net.Uri.parse("http://10.0.0.2/cover/a"))
                    .setDurationMs(durationMs)
                    .build(),
            ).build(),
    )

    @Test
    fun theSpeakerGetsTheTypeAndCoverTheAppNamed() {
        val media = castItem("https://relay.test/k-a#type=audio%2Fflac&art=https%3A%2F%2Fcovers.test%2Fa.jpg").media!!

        assertEquals("audio/flac", media.contentType)
        assertEquals("https://covers.test/a.jpg", media.metadata!!.images.single().url.toString())
    }

    @Test
    fun withoutNamesTheCoverStaysAndTheTypeIsGuessed() {
        val media = castItem("https://relay.test/k-a").media!!

        assertEquals("audio/mpeg", media.contentType)
        assertEquals("http://10.0.0.2/cover/a", media.metadata!!.images.single().url.toString())
    }

    /** A conversion reaches the speaker with no length it can read. */
    @Test
    fun theSpeakerGetsTheSongsLength() {
        assertEquals(213_000L, castItem("https://relay.test/k-a#type=audio%2Fmpeg", durationMs = 213_000L).media!!.streamDuration)
        assertEquals(MediaInfo.UNKNOWN_DURATION, castItem("https://relay.test/k-a#type=audio%2Fmpeg").media!!.streamDuration)
    }
}
