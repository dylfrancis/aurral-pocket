package expo.modules.systemdownloads

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.database.Cursor
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File

/**
 * Saves through the system's download provider, which carries on after Pocket
 * stops. It writes only to external storage, so each file moves in once whole.
 * Only this module's downloads are listed or removed: the app's WebViews use
 * the same provider.
 */
class SystemDownloadsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val manager: DownloadManager
    get() = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager

  /**
   * A download keeps no field of Pocket's own, so each one's destination and
   * key are kept here, by id.
   */
  private val records
    get() = context.getSharedPreferences("system-downloads", Context.MODE_PRIVATE)

  private var receiver: BroadcastReceiver? = null
  private var receiverContext: Context? = null

  /** A sweep never runs between a download's enqueue and its record. */
  private val enqueueLock = Any()

  override fun definition() =
    ModuleDefinition {
      Name("SystemDownloads")

      Events("onComplete")

      // The provider is a system app the user can turn off, and then it
      // answers nothing.
      Function("isAvailable") {
        try {
          context.getExternalFilesDir(null) != null &&
            manager.query(DownloadManager.Query().setFilterById(-1))?.use { true } == true
        } catch (_: Exception) {
          false
        }
      }

      AsyncFunction("enqueueAsync") {
          url: String,
          headers: Map<String, String>,
          destination: String,
          title: String?,
          allowMetered: Boolean,
          key: String,
        ->
        val incoming = incomingFileFor(fileOf(destination))
        incoming.parentFile?.mkdirs()
        // The provider gives a download a new name rather than replace a file.
        incoming.delete()
        val request =
          DownloadManager
            .Request(Uri.parse(url))
            .setDestinationUri(Uri.fromFile(incoming))
            .setAllowedOverMetered(allowMetered)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
        if (title != null) request.setTitle(title)
        headers.forEach { (field, value) -> request.addRequestHeader(field, value) }
        synchronized(enqueueLock) {
          val id = manager.enqueue(request)
          val record = JSONObject().put("destination", destination).put("key", key)
          records.edit().putString(id.toString(), record.toString()).apply()
          id
        }
      }

      // The provider deletes a removed download's part, unless it's on a card
      // that's out at the time. Those are found here once the card is back.
      AsyncFunction("sweepIncomingAsync") {
        synchronized(enqueueLock) {
          val kept = mutableSetOf<String>()
          // No answer, as with the provider turned off, deletes nothing.
          (manager.query(DownloadManager.Query()) ?: return@AsyncFunction null).use { cursor ->
            while (cursor.moveToNext()) {
              val id = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_ID))
              val record = recordOf(id) ?: continue
              cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI))?.let { uri ->
                runCatching { kept += fileOf(uri).canonicalPath }
              }
              record.optString("destination").takeIf { it.isNotEmpty() }?.let { destination ->
                runCatching { kept += incomingFileFor(fileOf(destination)).canonicalPath }
              }
            }
          }
          for (folder in context.getExternalFilesDirs(null).filterNotNull()) {
            File(folder, INCOMING).listFiles()?.forEach { file ->
              if (file.isFile && file.canonicalPath !in kept) file.delete()
            }
          }
        }
      }

      AsyncFunction("listAsync") {
        // No answer isn't an empty list: the provider can be turned off for
        // a while, and its downloads are still there when it comes back.
        val rows = query(DownloadManager.Query()) ?: return@AsyncFunction emptyList<Map<String, Any?>>()
        // A record whose download the system no longer has is let go.
        val listed = rows.map { it["id"].toString() }.toSet()
        val editor = records.edit()
        records.all.keys.filter { it !in listed }.forEach { editor.remove(it) }
        editor.apply()
        rows
      }

      AsyncFunction("statusAsync") { id: Long ->
        if (!records.contains(id.toString())) return@AsyncFunction null
        query(DownloadManager.Query().setFilterById(id))?.firstOrNull()
      }

      AsyncFunction("finishAsync") { id: Long ->
        val localUri =
          manager.query(DownloadManager.Query().setFilterById(id))?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI)) else null
          } ?: throw IllegalStateException("Download $id has no file")
        val destination =
          recordOf(id)?.optString("destination")?.takeIf { it.isNotEmpty() }
            ?: throw IllegalStateException("Download $id has no destination")
        val from = fileOf(localUri)
        val to = fileOf(destination)
        to.parentFile?.mkdirs()
        // Shared storage and the app's own folder are separate file systems,
        // where a rename fails.
        if (!from.renameTo(to)) {
          from.copyTo(to, overwrite = true)
          from.delete()
        }
        removeDownloads(listOf(id))
        to.length().toDouble()
      }

      AsyncFunction("removeAsync") { ids: List<Long> ->
        removeDownloads(ids.filter { records.contains(it.toString()) })
      }

      OnCreate { startListening() }

      OnDestroy { stopListening() }
    }

  /**
   * A file going to an SD card waits on the card, so it never takes room on
   * the phone and moves in without a copy. The rest wait in the phone's shared
   * storage.
   */
  private fun incomingFileFor(to: File): File {
    val path = to.canonicalPath
    val base =
      context.getExternalFilesDirs(null).filterNotNull().firstOrNull { folder ->
        path.startsWith(folder.canonicalPath + File.separator)
      } ?: context.getExternalFilesDir(null)
        ?: throw IllegalStateException("Shared storage isn't mounted")
    // Each account saves to a folder of its own, and two accounts can hold a
    // song under the same file name.
    return File(File(base, INCOMING), "${to.parentFile?.name.orEmpty()}-${to.name}")
  }

  /** Removing a download deletes its file, whole or not. */
  private fun removeDownloads(ids: List<Long>) {
    if (ids.isEmpty()) return
    manager.remove(*ids.toLongArray())
    val editor = records.edit()
    ids.forEach { editor.remove(it.toString()) }
    editor.apply()
  }

  private fun recordOf(id: Long): JSONObject? =
    records.getString(id.toString(), null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** This module's downloads only. Null when the provider gives no answer. */
  private fun query(query: DownloadManager.Query): List<Map<String, Any?>>? {
    val rows = mutableListOf<Map<String, Any?>>()
    (manager.query(query) ?: return null).use { cursor ->
      while (cursor.moveToNext()) {
        val id = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_ID))
        val record = recordOf(id) ?: continue
        rows += rowOf(cursor, id, record)
      }
    }
    return rows
  }

  private fun rowOf(
    cursor: Cursor,
    id: Long,
    record: JSONObject,
  ): Map<String, Any?> =
    mapOf(
      "id" to id,
      "destination" to record.optString("destination"),
      "key" to record.optString("key"),
      "status" to statusName(cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))),
      "reason" to cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)),
    )

  private fun statusName(status: Int): String =
    when (status) {
      DownloadManager.STATUS_RUNNING -> "running"
      DownloadManager.STATUS_PAUSED -> "paused"
      DownloadManager.STATUS_SUCCESSFUL -> "successful"
      DownloadManager.STATUS_FAILED -> "failed"
      else -> "pending"
    }

  private fun fileOf(uri: String): File = File(Uri.parse(uri).path ?: throw IllegalArgumentException("Not a file URI: $uri"))

  // The completion broadcast comes from the download provider, which is
  // another app, so the receiver is exported.
  @SuppressLint("UnspecifiedRegisterReceiverFlag")
  private fun startListening() {
    val context = appContext.reactContext?.applicationContext ?: return
    val receiver =
      object : BroadcastReceiver() {
        override fun onReceive(
          context: Context,
          intent: Intent,
        ) {
          val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1)
          if (id != -1L) sendEvent("onComplete", mapOf("id" to id))
        }
      }
    val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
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

  companion object {
    private const val INCOMING = "saved-offline-incoming"
  }
}
