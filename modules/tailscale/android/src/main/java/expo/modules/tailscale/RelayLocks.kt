package expo.modules.tailscale

import android.annotation.SuppressLint
import android.content.Context
import android.net.wifi.WifiManager
import android.os.PowerManager

/**
 * With the screen off the CPU and Wi-Fi would sleep, and a Cast device's song would stop once its
 * buffer ran out. Held only while the relay is busy, not for the whole session.
 */
internal class RelayLocks(context: Context) {
  private val wakeLock =
    context.getSystemService(PowerManager::class.java)
      ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AurralPocket:CastRelay")
      ?.apply { setReferenceCounted(false) }

  // High-performance mode is what ExoPlayer takes for streaming too.
  @Suppress("DEPRECATION")
  private val wifiLock =
    context.applicationContext.getSystemService(WifiManager::class.java)
      ?.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "AurralPocket:CastRelay")
      ?.apply { setReferenceCounted(false) }

  // Released when the relay goes quiet or stops, which it always reports: a timeout would cut off
  // a long song.
  @SuppressLint("WakelockTimeout")
  @Synchronized
  fun hold(busy: Boolean) {
    if (busy) {
      wakeLock?.acquire()
      wifiLock?.acquire()
    } else {
      if (wakeLock?.isHeld == true) wakeLock.release()
      if (wifiLock?.isHeld == true) wifiLock.release()
    }
  }
}
