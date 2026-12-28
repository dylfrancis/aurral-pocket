package com.margelo.nitro.nitroplayer.core

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import kotlin.math.round

internal data class StreamFormat(
    val codec: String = "",
    val kbps: Double = 0.0,
    val sampleRate: Double = 0.0,
    val bits: Double = 0.0,
)

// Inspect the selected input track, never the mixer's resampled PCM output.
@UnstableApi
internal fun selectedStreamFormat(tracks: Tracks): StreamFormat {
    for (group in tracks.groups) {
        if (group.type != C.TRACK_TYPE_AUDIO) continue
        for (index in 0 until group.length) {
            if (group.isTrackSelected(index)) return streamFormat(group.getTrackFormat(index))
        }
    }
    return StreamFormat()
}

@UnstableApi
internal fun streamFormat(format: Format): StreamFormat {
    val codec = when (format.sampleMimeType) {
        MimeTypes.AUDIO_FLAC -> "FLAC"
        MimeTypes.AUDIO_ALAC -> "ALAC"
        MimeTypes.AUDIO_RAW -> "PCM"
        MimeTypes.AUDIO_MPEG -> "MP3"
        MimeTypes.AUDIO_AAC -> "AAC"
        MimeTypes.AUDIO_OPUS -> "Opus"
        MimeTypes.AUDIO_VORBIS -> "Vorbis"
        else -> ""
    }
    val bits = when (format.pcmEncoding) {
        C.ENCODING_PCM_8BIT -> 8
        C.ENCODING_PCM_16BIT, C.ENCODING_PCM_16BIT_BIG_ENDIAN -> 16
        C.ENCODING_PCM_24BIT, C.ENCODING_PCM_24BIT_BIG_ENDIAN -> 24
        C.ENCODING_PCM_32BIT, C.ENCODING_PCM_32BIT_BIG_ENDIAN, C.ENCODING_PCM_FLOAT -> 32
        else -> 0
    }
    val rate = format.averageBitrate.coerceAtLeast(0)
    return StreamFormat(codec, round(rate / 1000.0), format.sampleRate.coerceAtLeast(0).toDouble(), bits.toDouble())
}
