package expo.modules.linksettings

import android.content.Context
import android.content.Intent
import android.content.pm.verify.domain.DomainVerificationManager
import android.content.pm.verify.domain.DomainVerificationUserState
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android 12 and later open another company's links in Pocket only once the
 * person turns each site on under App info › Open by default. This reads which
 * are on, and opens that page.
 */
class LinkSettingsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() =
    ModuleDefinition {
      Name("LinkSettings")

      Function("getLinkStates") { linkStates() }

      Function("openByDefaultSettings") { openByDefaultSettings() }

      Function("consumeLaunchLink") { url: String -> consumeLaunchLink(url) }
    }

  /**
   * React Native reads the link that opened Pocket from the activity's intent
   * each time the app's screens start: after a reload, or when the activity is
   * rebuilt for a font or display size change. Once the link is open, it's
   * taken off, so it doesn't open again.
   */
  private fun consumeLaunchLink(url: String) {
    val intent = appContext.currentActivity?.intent ?: return
    if (intent.data?.toString() == url) clearLink(intent)
  }

  /**
   * Whether links may open Pocket at all, and each site's state. Null before
   * Android 12, which asks which app to use instead.
   */
  private fun linkStates(): Map<String, Any>? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    val manager = context.getSystemService(DomainVerificationManager::class.java) ?: return null
    val state = manager.getDomainVerificationUserState(context.packageName) ?: return null
    return mapOf(
      "allowed" to state.isLinkHandlingAllowed,
      "hosts" to
        state.hostToStateMap.mapValues { (_, value) ->
          when (value) {
            DomainVerificationUserState.DOMAIN_STATE_SELECTED -> "selected"
            DomainVerificationUserState.DOMAIN_STATE_VERIFIED -> "verified"
            else -> "none"
          }
        },
    )
  }

  /** App info › Open by default, or App info before Android 12. */
  private fun openByDefaultSettings() {
    val action =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS
      } else {
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS
      }
    val intent =
      Intent(action, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(intent)
    } catch (error: android.content.ActivityNotFoundException) {
      // Some phones leave the Open by default page out of their settings app.
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }
  }
}
