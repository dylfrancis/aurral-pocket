package expo.modules.storagevolumes

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.storage.StorageManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Pocket's folder on each SD card, or other removable volume, that Android has
 * mounted for writing. The folder needs no permission, and Android deletes it
 * with Pocket.
 */
class StorageVolumesModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private var receiver: BroadcastReceiver? = null
  private var receiverContext: Context? = null

  override fun definition() =
    ModuleDefinition {
      Name("StorageVolumes")

      Events("onChange")

      Function("listRemovable") { removableVolumes() }

      OnCreate { startListening() }

      OnDestroy { stopListening() }
    }

  private fun removableVolumes(): List<Map<String, String>> {
    val manager = context.getSystemService(Context.STORAGE_SERVICE) as StorageManager
    // Null for a volume that isn't mounted.
    return context.getExternalFilesDirs(null).filterNotNull().mapNotNull { folder ->
      val volume = manager.getStorageVolume(folder) ?: return@mapNotNull null
      // A card being ejected reads as "ejecting", and one mounted read-only
      // can't take a save.
      val writable = Environment.getExternalStorageState(folder) == Environment.MEDIA_MOUNTED
      // The id is the card's own, so the same card is known when it's back.
      val id = volume.uuid
      if (volume.isPrimary || !volume.isRemovable || !writable || id == null) {
        null
      } else {
        mapOf(
          "id" to id,
          "label" to volume.getDescription(context),
          "uri" to Uri.fromFile(folder).toString(),
        )
      }
    }
  }

  private fun startListening() {
    val context = appContext.reactContext?.applicationContext ?: return
    val receiver =
      object : BroadcastReceiver() {
        override fun onReceive(
          context: Context,
          intent: Intent,
        ) {
          sendEvent("onChange", emptyMap<String, Any>())
        }
      }
    val filter =
      IntentFilter().apply {
        addAction(Intent.ACTION_MEDIA_MOUNTED)
        addAction(Intent.ACTION_MEDIA_EJECT)
        addAction(Intent.ACTION_MEDIA_UNMOUNTED)
        addAction(Intent.ACTION_MEDIA_REMOVED)
        addAction(Intent.ACTION_MEDIA_BAD_REMOVAL)
        addDataScheme("file")
      }
    // Only the system sends these, which reaches a receiver that isn't
    // exported.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      context.registerReceiver(receiver, filter)
    }
    this.receiver = receiver
    receiverContext = context
  }

  private fun stopListening() {
    receiver?.let { runCatching { receiverContext?.unregisterReceiver(it) } }
    receiver = null
    receiverContext = null
  }
}
