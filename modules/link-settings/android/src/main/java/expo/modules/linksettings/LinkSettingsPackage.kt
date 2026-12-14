package expo.modules.linksettings

import android.app.Application
import android.content.Context
import com.facebook.react.ReactActivity
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

class LinkSettingsPackage : Package {
  override fun createApplicationLifecycleListeners(
    context: Context,
  ): List<ApplicationLifecycleListener> =
    listOf(
      object : ApplicationLifecycleListener {
        override fun onCreate(application: Application) {
          application.registerActivityLifecycleCallbacks(LaunchLinkCallbacks())
        }
      },
    )

  override fun createReactActivityLifecycleListeners(
    activityContext: Context,
  ): List<ReactActivityLifecycleListener> =
    (activityContext as? ReactActivity)?.let { listOf(NewLinkListener(it)) } ?: emptyList()
}
