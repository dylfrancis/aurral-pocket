package expo.modules.discord

import android.app.Activity
import android.content.Context

/** A build without Discord's SDK: Discord is unavailable. */
internal object DiscordBridge {
  const val isAvailable = false

  fun attach(activity: Activity) {}

  fun isDiscordInstalled(context: Context): Boolean = false

  fun show(appId: Long, song: DiscordSong, done: (String?) -> Unit) {
    done("This build has no Discord SDK")
  }

  fun clear() {}

  fun stop() {}
}
