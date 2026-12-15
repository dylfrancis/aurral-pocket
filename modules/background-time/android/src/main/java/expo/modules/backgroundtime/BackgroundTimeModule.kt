package expo.modules.backgroundtime

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Says when the app's time in the background is up. React Native stops JS
 * timers while an Android app is in the background, but a Handler keeps
 * counting, as Media3 counts the time it keeps a paused player's service in
 * the foreground.
 */
class BackgroundTimeModule : Module() {
  private val handler = Handler(Looper.getMainLooper())

  /** Main thread only. */
  private val holds = mutableMapOf<String, Runnable>()

  override fun definition() =
    ModuleDefinition {
      Name("BackgroundTime")

      Events("onEnding")

      AsyncFunction("hold") { id: String, ms: Double ->
        hold(id, ms.toLong())
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("release") { id: String ->
        release(id)
      }.runOnQueue(Queues.MAIN)

      OnDestroy { handler.removeCallbacksAndMessages(null) }
    }

  private fun hold(id: String, ms: Long) {
    // JS numbers its holds afresh when it reloads.
    release(id)
    val ending = Runnable {
      holds.remove(id)
      sendEvent("onEnding", mapOf("id" to id))
    }
    holds[id] = ending
    handler.postDelayed(ending, ms.coerceAtLeast(0))
  }

  private fun release(id: String) {
    holds.remove(id)?.let(handler::removeCallbacks)
  }
}
