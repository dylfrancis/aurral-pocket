package expo.modules.linksettings

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.facebook.react.ReactActivity
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

private val LINK_ACTIONS =
  setOf(Intent.ACTION_VIEW, Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)

/**
 * When Android brings Pocket's activity back instead of starting it fresh, it
 * hands back the intent that first opened it, link or share included. That
 * link was opened then, so it's taken off before expo-sharing and React
 * Native read the intent.
 */
internal class LaunchLinkCallbacks : Application.ActivityLifecycleCallbacks {
  // Restored after Android closed the app in the background, or rebuilt for a
  // font or display size change. Only this callback gets the saved state, as
  // MainActivity hands React Native null; Android 9 and older don't call it.
  override fun onActivityPreCreated(activity: Activity, savedInstanceState: Bundle?) {
    if (savedInstanceState != null) dropLaunchLink(activity)
  }

  // Reopened from Recents after the activity was closed with Back.
  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
    val flags = activity.intent?.flags ?: return
    if (flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) dropLaunchLink(activity)
  }

  override fun onActivityStarted(activity: Activity) = Unit

  override fun onActivityResumed(activity: Activity) = Unit

  override fun onActivityPaused(activity: Activity) = Unit

  override fun onActivityStopped(activity: Activity) = Unit

  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit

  override fun onActivityDestroyed(activity: Activity) = Unit
}

/**
 * A link tapped after Android closed Pocket in the background brings the
 * activity back and arrives in onNewIntent, before the app has started
 * listening for links, so React Native's event for it goes unheard. Put on
 * the activity, it's read as the link that opened Pocket instead. When the
 * app was already listening, the link inbox drops the second arrival.
 */
internal class NewLinkListener(activity: ReactActivity) : ReactActivityLifecycleListener {
  private val activity = WeakReference(activity)

  override fun onNewIntent(intent: Intent?): Boolean {
    val activity = activity.get() ?: return false
    if (intent == null) return false
    launchIntentFor(activity, intent)?.let { activity.intent = it }
    return false
  }
}

private fun dropLaunchLink(activity: Activity) {
  if (activity !is ReactActivity) return
  val intent = activity.intent ?: return
  if (intent.action in LINK_ACTIONS) clearLink(intent)
}

/** Leaves the intent as a plain launch. Clearing the data clears the type too. */
internal fun clearLink(intent: Intent) {
  intent.action = Intent.ACTION_MAIN
  intent.data = null
}

private fun launchIntentFor(context: Context, intent: Intent): Intent? =
  when (intent.action) {
    Intent.ACTION_VIEW -> intent.takeIf { it.data != null }
    // expo-sharing keeps the share itself, and reads it once this link opens
    // Pocket, as on a cold start.
    Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE ->
      shareIntoLink(context)?.let { Intent(Intent.ACTION_VIEW, it) }
    else -> null
  }

/** The link expo-sharing opens Pocket with, from the scheme its plugin writes. */
private fun shareIntoLink(context: Context): Uri? {
  val id = context.resources.getIdentifier("share_into_scheme", "string", context.packageName)
  if (id == 0) return null
  return Uri.parse("${context.getString(id)}://expo-sharing")
}
