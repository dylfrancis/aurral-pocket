package com.margelo.nitro.nitroplayer.core

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.TrackGroup
import androidx.media3.common.Tracks
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class StreamFormatTest {
    @Test
    fun readsOnlyTheSelectedAudioTrack() {
        val flac = Format.Builder()
            .setSampleMimeType(MimeTypes.AUDIO_FLAC)
            .setAverageBitrate(2350000)
            .setSampleRate(96000)
            .setPcmEncoding(C.ENCODING_PCM_24BIT)
            .build()
        val alternate = flac.buildUpon().setSampleRate(44100).build()
        val group = Tracks.Group(
            TrackGroup(alternate, flac), false,
            intArrayOf(C.FORMAT_HANDLED, C.FORMAT_HANDLED), booleanArrayOf(false, true),
        )
        assertEquals(StreamFormat("FLAC", 2350.0, 96000.0, 24.0), selectedStreamFormat(Tracks(listOf(group))))
        assertEquals(StreamFormat(), selectedStreamFormat(Tracks.EMPTY))
    }

    @Test
    fun leavesUnknownBitrateAndDepthUnset() {
        val aac = Format.Builder().setSampleMimeType(MimeTypes.AUDIO_AAC).setSampleRate(48000).build()
        assertEquals(StreamFormat("AAC", 0.0, 48000.0, 0.0), streamFormat(aac))
    }
}
