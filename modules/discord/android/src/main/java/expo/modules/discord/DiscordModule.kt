package expo.modules.discord

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class DiscordSong : Record {
  @Field val title: String = ""
  @Field val artist: String? = null
  @Field val album: String? = null
  @Field val coverUrl: String? = null
  @Field val buttonUrl: String? = null
  @Field val startMs: Double = 0.0
  @Field val endMs: Double = 0.0
}

private class DiscordException(message: String) : CodedException(message)

/**
 * Shows the song through the Discord app on the phone, which needs no sign-in
 * in Aurral: Discord shows it on whichever account the app is signed in to.
 */
class DiscordModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Discord")

    Constant("isAvailable") { DiscordBridge.isAvailable }

    Constant("needsSignIn") { false }

    OnCreate {
      Handler(Looper.getMainLooper()).post {
        appContext.currentActivity?.let(DiscordBridge::attach)
      }
    }

    OnActivityEntersForeground {
      appContext.currentActivity?.let(DiscordBridge::attach)
    }

    AsyncFunction("isDiscordInstalled") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      DiscordBridge.isDiscordInstalled(context)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("show") { appId: String, song: DiscordSong, promise: Promise ->
      DiscordBridge.show(appId.toLong(), song) { error ->
        if (error == null) promise.resolve(null) else promise.reject(DiscordException(error))
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clear") {
      DiscordBridge.clear()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("disconnect") {
      DiscordBridge.stop()
    }.runOnQueue(Queues.MAIN)
  }
}
