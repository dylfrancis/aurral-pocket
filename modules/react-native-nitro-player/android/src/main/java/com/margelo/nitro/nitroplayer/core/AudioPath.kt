package com.margelo.nitro.nitroplayer.core

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.margelo.nitro.nitroplayer.AudioPathSnapshot
import com.margelo.nitro.nitroplayer.equalizer.EqualizerCore
import com.margelo.nitro.nitroplayer.media.PathRenderersFactory

/** AudioTrack is the handoff to Android. Device capabilities and the default
 * mixer rate cannot tell us what a particular DAC is receiving. */
@UnstableApi
internal fun TrackPlayerCore.audioPathSnapshot(): AudioPathSnapshot? {
    if (isCastingField) return null
    val local = exo.player as? ExoPlayer ?: return null
    val id = local.currentMediaItem?.mediaId ?: return null
    val track = PathRenderersFactory.current(local.audioSessionId)
    val route = track?.routedDevice
    val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = manager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    val eq = EqualizerCore.getInstance(context)
    return AudioPathSnapshot(
        entryId = extractTrackId(id),
        sampleRate = track?.sampleRate?.toDouble() ?: 0.0,
        bitsPerSample = when (track?.audioFormat) {
            AudioFormat.ENCODING_PCM_8BIT -> 8.0
            AudioFormat.ENCODING_PCM_16BIT -> 16.0
            AudioFormat.ENCODING_PCM_24BIT_PACKED -> 24.0
            AudioFormat.ENCODING_PCM_32BIT, AudioFormat.ENCODING_PCM_FLOAT -> 32.0
            else -> 0.0
        },
        channels = track?.channelCount?.toDouble() ?: 0.0,
        playerVolume = local.volume.toDouble(),
        boostDb = eq.activeBoostDb(),
        speed = local.playbackParameters.speed.toDouble(),
        equalized = eq.isEnabled() && eq.getBands().any { it.gainDb != 0.0 },
        systemVolume = if (max > 0) manager.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / max else -1.0,
        transport = when (route?.type) {
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "Bluetooth A2DP"
            AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth SCO"
            AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER -> "Bluetooth LE"
            AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_ACCESSORY -> "USB"
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_LINE_ANALOG -> "Wired"
            AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "Built-in"
            AudioDeviceInfo.TYPE_HDMI, AudioDeviceInfo.TYPE_HDMI_ARC, AudioDeviceInfo.TYPE_HDMI_EARC -> "HDMI"
            else -> ""
        },
        device = route?.productName?.toString().orEmpty(),
    )
}
