package expo.modules.castdevices

import android.net.nsd.NsdManager
import android.os.Handler
import android.os.Looper
import androidx.mediarouter.media.MediaRouter
import androidx.mediarouter.media.MediaRouter.RouteInfo
import com.google.android.gms.cast.CastDevice
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManagerListener
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.roundToInt

private const val CONNECT_TIMEOUT_MS = 20_000L

internal class CastUnavailableException :
  CodedException("Google Cast isn't available on this device.")

/**
 * The audio engine owns the Cast session. This lists the devices, picks one
 * and sets its volume. Cast and MediaRouter answer on the main thread only.
 */
class CastDevicesModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var isWatching = false
  private var bonjour: BonjourSearch? = null

  /** The router the callback was added to, which is the one to remove it from. */
  private var scannedRouter: MediaRouter? = null
  private var attempt: Promise? = null
  private val timeout = Runnable { finish(false) }

  /** Null without Google Play services. */
  private val castContext: CastContext?
    get() =
      try {
        appContext.reactContext?.let { CastContext.getSharedInstance(it) }
      } catch (_: Exception) {
        null
      }

  private val routeCallback =
    object : MediaRouter.Callback() {
      override fun onRouteAdded(router: MediaRouter, route: RouteInfo) = emit()

      override fun onRouteRemoved(router: MediaRouter, route: RouteInfo) = emit()

      override fun onRouteChanged(router: MediaRouter, route: RouteInfo) = emit()

      override fun onRouteSelected(router: MediaRouter, route: RouteInfo, reason: Int) = emit()

      override fun onRouteUnselected(router: MediaRouter, route: RouteInfo, reason: Int) = emit()

      override fun onRouteVolumeChanged(router: MediaRouter, route: RouteInfo) = emit()
    }

  private val sessionListener =
    object : SessionManagerListener<CastSession> {
      override fun onSessionStarted(session: CastSession, sessionId: String) = finish(true)

      override fun onSessionStartFailed(session: CastSession, error: Int) = finish(false)

      override fun onSessionStarting(session: CastSession) = Unit

      override fun onSessionEnding(session: CastSession) = Unit

      override fun onSessionEnded(session: CastSession, error: Int) = Unit

      override fun onSessionResuming(session: CastSession, sessionId: String) = Unit

      override fun onSessionResumed(session: CastSession, wasSuspended: Boolean) = Unit

      override fun onSessionResumeFailed(session: CastSession, error: Int) = Unit

      override fun onSessionSuspended(session: CastSession, reason: Int) = Unit
    }

  override fun definition() =
    ModuleDefinition {
      Name("CastDevices")

      AsyncFunction("discoverBonjour") { types: List<String>, promise: Promise ->
        bonjour?.finish()
        val manager = appContext.reactContext?.getSystemService(NsdManager::class.java)
        if (manager == null) {
          promise.resolve(emptyList<String>())
        } else {
          val search = BonjourSearch(manager) { promise.resolve(it) }
          bonjour = search
          search.start(types)
        }
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("stopBonjour") {
        bonjour?.finish()
        bonjour = null
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("discoverDlna") { host: String, requests: List<String>, promise: Promise ->
        kotlin.concurrent.thread {
          runCatching { discoverRenderers(host, requests) }
            .onSuccess { promise.resolve(it) }
            .onFailure { promise.reject("ERR_SSDP", "DLNA discovery failed", it) }
        }
      }

      Events("onChange")

      AsyncFunction("start") {
        // Rather than watch nothing: the sheet would wait for devices that
        // can never be reported.
        if (castContext == null) throw CastUnavailableException()
        isWatching = true
        startScan()
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("stop") {
        isWatching = false
        stopScan()
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("connect") { id: String, promise: Promise ->
        connect(id, promise)
      }.runOnQueue(Queues.MAIN)

      // The id is the device's in the list, so the app can remember choices made for it there.
      AsyncFunction("connectedDevice") {
        val device = castContext?.sessionManager?.currentCastSession?.castDevice
        val route =
          castRoutes().firstOrNull { it.isSelected }
            ?: device?.let { session -> castRoutes().firstOrNull { castDeviceOf(it)?.isSameDevice(session) == true } }
        val address = (device ?: route?.let(::castDeviceOf))?.inetAddress?.hostAddress
        if (route == null || address == null) null else mapOf("id" to route.id, "address" to address)
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("setVolume") { volume: Double ->
        castRoutes().firstOrNull { it.isSelected }?.let {
          it.requestSetVolume((volume * it.volumeMax).roundToInt())
        }
        Unit
      }.runOnQueue(Queues.MAIN)

      OnActivityEntersForeground {
        mainHandler.post { if (isWatching) startScan() }
      }

      // A scan keeps the Wi-Fi radio busy.
      OnActivityEntersBackground {
        mainHandler.post {
          bonjour?.finish()
          stopScan()
        }
      }

      OnDestroy {
        mainHandler.post {
          bonjour?.finish()
          stopScan()
          // The Cast SDK outlives this module and would keep its listener.
          finish(false)
        }
      }
    }

  private fun startScan() {
    if (scannedRouter != null) return
    val context = appContext.reactContext ?: return
    val selector = castContext?.mergedSelector ?: return
    scannedRouter =
      MediaRouter.getInstance(context).also {
        it.addCallback(
          selector,
          routeCallback,
          // Unfiltered, for a route that only starts or stops matching.
          MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY or MediaRouter.CALLBACK_FLAG_UNFILTERED_EVENTS,
        )
      }
    emit()
  }

  private fun stopScan() {
    scannedRouter?.removeCallback(routeCallback)
    scannedRouter = null
  }

  private fun castRoutes(): List<RouteInfo> {
    val context = appContext.reactContext ?: return emptyList()
    val selector = castContext?.mergedSelector ?: return emptyList()
    return MediaRouter.getInstance(context).routes.filter {
      it.isEnabled && !it.isDefaultOrBluetooth && it.matchesSelector(selector)
    }
  }

  private fun connect(
    id: String,
    promise: Promise,
  ) {
    finish(false)
    val sessions = castContext?.sessionManager
    val route = castRoutes().firstOrNull { it.id == id }
    if (sessions == null || route == null) {
      promise.resolve(false)
      return
    }
    // Selecting the route it's already on starts nothing to wait for.
    if (route.isSelected && sessions.currentCastSession?.isConnected == true) {
      promise.resolve(true)
      return
    }
    attempt = promise
    sessions.addSessionManagerListener(sessionListener, CastSession::class.java)
    mainHandler.postDelayed(timeout, CONNECT_TIMEOUT_MS)
    // The Cast SDK leaves the device it was on and starts a session here.
    route.select()
  }

  private fun finish(connected: Boolean) {
    val ended = attempt ?: return
    attempt = null
    mainHandler.removeCallbacks(timeout)
    castContext?.sessionManager?.removeSessionManagerListener(sessionListener, CastSession::class.java)
    ended.resolve(connected)
  }

  private fun emit() {
    val routes = castRoutes()
    val selected = routes.firstOrNull { it.isSelected }
    sendEvent(
      "onChange",
      mapOf(
        "devices" to
          routes.map {
            mapOf("id" to it.id, "name" to it.name, "kind" to kindOf(it), "connected" to it.isSelected)
          },
        "volume" to selected?.takeIf { it.volumeMax > 0 }?.let { it.volume.toDouble() / it.volumeMax },
      ),
    )
  }

  private fun castDeviceOf(route: RouteInfo): CastDevice? = route.extras?.let { CastDevice.getFromBundle(it) }

  private fun kindOf(route: RouteInfo): String =
    when {
      route.isGroup || route.deviceType == RouteInfo.DEVICE_TYPE_GROUP -> "group"
      route.deviceType == RouteInfo.DEVICE_TYPE_TV -> "tv"
      else -> "speaker"
    }
}
