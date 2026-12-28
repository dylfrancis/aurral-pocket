package com.margelo.nitro.nitroplayer.media

import android.content.Context
import android.media.AudioTrack
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.AudioTrackAudioOutput
import androidx.media3.exoplayer.audio.AudioTrackAudioOutputProvider
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.ForwardingAudioOutputProvider
import java.lang.ref.WeakReference

/** Keep Media3's standard sink and provider. Observe the actual track they
 * create without opening a second track or changing the output format. */
@UnstableApi
internal class PathRenderersFactory(context: Context) : DefaultRenderersFactory(context) {
    companion object {
        @Volatile private var output: WeakReference<AudioTrack>? = null

        fun current(sessionId: Int): AudioTrack? = output?.get()?.takeIf {
            it.state == AudioTrack.STATE_INITIALIZED && it.audioSessionId == sessionId
        }
    }

    override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioOutputPlaybackParams: Boolean): AudioSink {
        val provider = object : ForwardingAudioOutputProvider(AudioTrackAudioOutputProvider.Builder(context).build()) {
            override fun getAudioOutput(config: AudioOutputProvider.OutputConfig): AudioOutput {
                val created = super.getAudioOutput(config)
                output = (created as? AudioTrackAudioOutput)?.audioTrack?.let { WeakReference(it) }
                return created
            }
        }
        return DefaultAudioSink.Builder(context)
            .setEnableFloatOutput(enableFloatOutput)
            .setEnableAudioOutputPlaybackParameters(enableAudioOutputPlaybackParams)
            .setAudioOutputProvider(provider)
            .build()
    }
}
