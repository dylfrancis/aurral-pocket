package expo.modules.castdevices

import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import java.net.Inet4Address
import java.util.ArrayDeque

// NSD callbacks are delivered on a binder thread. Serialize the lifecycle on
// main and resolve one service at a time for older Android versions.
@Suppress("DEPRECATION")
internal class BonjourSearch(
  private val manager: NsdManager,
  private val complete: (List<Map<String, Any>>) -> Unit,
) {
  private val main = Handler(Looper.getMainLooper())
  private val listeners = mutableListOf<NsdManager.DiscoveryListener>()
  private val queue = ArrayDeque<Pair<String, NsdServiceInfo>>()
  private val results = mutableListOf<Map<String, Any>>()
  private val timeout = Runnable { finish() }
  private var resolving = false
  private var finished = false

  fun start(types: List<String>) {
    main.postDelayed(timeout, 2500)
    for (type in types) {
      val listener = object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(serviceType: String) = Unit
        override fun onDiscoveryStopped(serviceType: String) = Unit
        override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
        override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
        override fun onServiceLost(service: NsdServiceInfo) = Unit
        override fun onServiceFound(service: NsdServiceInfo) {
          main.post {
            if (finished || queue.size + results.size >= 64) return@post
            queue.addLast(type to service)
            resolveNext()
          }
        }
      }
      runCatching { manager.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener) }
        .onSuccess { listeners.add(listener) }
    }
  }

  private fun resolveNext() {
    if (finished || resolving) return
    val (type, service) = queue.pollFirst() ?: return
    resolving = true
    val listener = object : NsdManager.ResolveListener {
      override fun onResolveFailed(info: NsdServiceInfo, error: Int) = resolved(null)
      override fun onServiceResolved(info: NsdServiceInfo) = resolved(info)

      private fun resolved(info: NsdServiceInfo?) {
        main.post {
          if (finished) return@post
          val address = info?.host as? Inet4Address
          if (info != null && address != null) {
            results.add(mapOf(
              "type" to type,
              "host" to address.hostAddress.orEmpty(),
              "port" to info.port,
              "path" to info.attributes["path"]?.toString(Charsets.UTF_8).orEmpty(),
            ))
          }
          resolving = false
          resolveNext()
        }
      }
    }
    runCatching { manager.resolveService(service, listener) }
      .onFailure { listener.onResolveFailed(service, NsdManager.FAILURE_INTERNAL_ERROR) }
  }

  fun finish() {
    if (finished) return
    finished = true
    main.removeCallbacks(timeout)
    listeners.forEach { runCatching { manager.stopServiceDiscovery(it) } }
    listeners.clear()
    queue.clear()
    complete(results)
  }
}
