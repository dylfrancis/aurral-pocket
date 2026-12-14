package expo.modules.tailscale

import android.app.ActivityManager
import android.content.Context
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class StartOptions : Record {
  /** Through the app's own Tailscale node, or straight over the network. */
  @Field val tailnet: Boolean = true
  @Field val upstream: String = ""
  @Field val node: String? = null
  @Field val hostname: String = "aurral-pocket"
  @Field val controlURL: String? = null
  @Field val authKey: String? = null
  @Field val port: Int = 0
  @Field val verbose: Boolean = false
  /** The system key store's alias for a client certificate, for mTLS. */
  @Field val certificate: String? = null
}

class RelayOptions : Record {
  /** The Cast device's IP address. */
  @Field val peer: String = ""
  /** The server as the app reaches it: its own origin, or the loopback gateway's. */
  @Field val origin: String = ""
  @Field val headers: Map<String, String> = emptyMap()
  @Field val port: Int = 0
}

internal const val OFF_STATUS = """{"state":"Off"}"""

internal class GatewayUnavailableException :
  CodedException("Tailscale isn't built into this copy of Aurral Pocket.")

/**
 * The loopback gateway, which reaches the server over the app's own Tailscale node or with a client
 * certificate. GatewayBridge is the gomobile library, or a stub when it wasn't built.
 */
class TailscaleModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private var relayLocks: RelayLocks? = null

  private fun stopRelay() {
    GatewayBridge.stopRelay()
    relayLocks?.hold(false)
  }

  override fun definition() =
    ModuleDefinition {
      Name("Tailscale")

      Constant("isAvailable") { GatewayBridge.isAvailable }

      // The Cast relay is Android's only: iOS suspends the app while it casts.
      Constant("canRelay") { GatewayBridge.isAvailable }

      Events("onStatus")

      OnCreate {
        GatewayBridge.setStatusListener(context) { status ->
          sendEvent("onStatus", mapOf("status" to status))
        }
      }

      OnDestroy {
        GatewayBridge.clearStatusListener()
        // A reload starts the relay again if it's needed.
        stopRelay()
      }

      AsyncFunction("start") { options: StartOptions ->
        GatewayBridge.start(context, options)
      }

      AsyncFunction("stop") {
        GatewayBridge.stop()
      }

      AsyncFunction("forget") { controlURL: String?, node: String? ->
        GatewayBridge.forget(context, controlURL, node)
      }

      AsyncFunction("signIn") {
        GatewayBridge.signIn()
      }

      // Not a synchronous function: the gateway answers under a lock that a
      // start holds for as long as it takes, which would stop the JS thread.
      AsyncFunction("getStatus") {
        GatewayBridge.status()
      }

      AsyncFunction("startRelay") { options: RelayOptions ->
        val locks = relayLocks ?: RelayLocks(context).also { relayLocks = it }
        GatewayBridge.startRelay(context, options) { busy -> locks.hold(busy) }
      }

      AsyncFunction("relayUrls") { urls: List<String> ->
        GatewayBridge.relayUrls(urls)
      }

      AsyncFunction("stopRelay") {
        stopRelay()
      }

      AsyncFunction("closeBrowserTab") {
        closeBrowserTasks(context)
      }
    }
}

private const val BROWSER_PROXY_ACTIVITY = "expo.modules.webbrowser.BrowserProxyActivity"

/**
 * expo-web-browser opens a Custom Tab from a proxy activity in a task of its own, and Android has
 * no call to close the tab. The task is the app's, so removing it takes the tab with it and brings
 * back the app's own task, without starting an activity from the background.
 */
private fun closeBrowserTasks(context: Context) {
  val manager = context.getSystemService(ActivityManager::class.java) ?: return
  manager.appTasks.forEach { task ->
    // A task can end while this runs, and then its info throws.
    runCatching {
      if (task.taskInfo?.baseActivity?.className == BROWSER_PROXY_ACTIVITY) task.finishAndRemoveTask()
    }
  }
}
