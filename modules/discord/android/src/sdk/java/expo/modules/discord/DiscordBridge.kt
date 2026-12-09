package expo.modules.discord

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import com.discord.socialsdk.DiscordSocialSdkInit

/** Discord's Social SDK and discord_bridge.cpp. Call it on the main thread. */
internal object DiscordBridge {
  const val isAvailable = true

  private const val PUMP_MS = 200L
  /** The Discord app can be asleep or stopped, and then never answers. */
  private const val ANSWER_WITHIN_MS = 10_000L
  /** Long enough for a clear to reach the Discord app before the client goes. */
  private const val CLEAR_BEFORE_STOP_MS = 1_500L

  @Volatile private var loaded = false
  private var showing = false
  private var stopping = false
  private var nextRequest = 0L
  private val waiting = mutableMapOf<Long, (String?) -> Unit>()
  private val main = Handler(Looper.getMainLooper())
  private var pumping = false

  // The SDK hands over its results only when asked, so ask while it's showing
  // a song, an answer is due, or a clear is on its way.
  private val pump = object : Runnable {
    override fun run() {
      nativeRunCallbacks()
      if (showing || stopping || waiting.isNotEmpty()) {
        main.postDelayed(this, PUMP_MS)
      } else {
        pumping = false
      }
    }
  }

  private val stopNow = Runnable {
    stopping = false
    showing = false
    nativeStop()
  }

  /**
   * The SDK reaches the Discord app through the activity's context, so the
   * status waits for the app's screen to have opened once.
   */
  fun attach(activity: Activity) {
    DiscordSocialSdkInit.setEngineActivity(activity)
    if (!loaded) {
      System.loadLibrary("aurral_discord")
      loaded = true
    }
  }

  fun isDiscordInstalled(context: Context): Boolean =
    try {
      context.packageManager.getPackageInfo("com.discord", 0)
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }

  fun show(appId: Long, song: DiscordSong, done: (String?) -> Unit) {
    if (!loaded) {
      done("Aurral's screen hasn't opened yet")
      return
    }
    main.removeCallbacks(stopNow)
    stopping = false
    val request = ++nextRequest
    waiting[request] = done
    showing = true
    nativeShow(
      appId,
      song.title.toByteArray(),
      song.artist?.toByteArray(),
      song.album?.toByteArray(),
      song.coverUrl?.toByteArray(),
      song.buttonUrl?.toByteArray(),
      song.startMs.toLong(),
      song.endMs.toLong(),
      request,
    )
    main.postDelayed({ answer(request, "The Discord app didn't answer") }, ANSWER_WITHIN_MS)
    startPumping()
  }

  fun clear() {
    if (loaded) nativeClear()
    startPumping()
  }

  /** Clears the status, then lets go of the Discord app until the next song. */
  fun stop() {
    if (!loaded) return
    waiting.keys.toList().forEach { answer(it, "Discord was disconnected") }
    nativeClear()
    stopping = true
    main.removeCallbacks(stopNow)
    main.postDelayed(stopNow, CLEAR_BEFORE_STOP_MS)
    startPumping()
  }

  @JvmStatic
  fun onShown(request: Long, error: String?) {
    answer(request, error)
  }

  private fun answer(request: Long, error: String?) {
    waiting.remove(request)?.invoke(error)
  }

  private fun startPumping() {
    if (pumping || !loaded) return
    pumping = true
    main.post(pump)
  }

  @JvmStatic
  private external fun nativeShow(
    appId: Long,
    title: ByteArray,
    artist: ByteArray?,
    album: ByteArray?,
    coverUrl: ByteArray?,
    buttonUrl: ByteArray?,
    startMs: Long,
    endMs: Long,
    request: Long,
  )

  @JvmStatic private external fun nativeClear()

  @JvmStatic private external fun nativeStop()

  @JvmStatic private external fun nativeRunCallbacks()
}
