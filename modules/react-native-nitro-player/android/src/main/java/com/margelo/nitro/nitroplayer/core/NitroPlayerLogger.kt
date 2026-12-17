package com.margelo.nitro.nitroplayer.core

import android.content.Context
import android.util.Log
import com.margelo.nitro.NitroModules
import com.margelo.nitro.nitroplayer.BuildConfig
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

object NitroPlayerLogger {
    // Release builds log after `adb shell setprop log.tag.NitroPlayer DEBUG` and an app restart
    val isEnabled: Boolean = BuildConfig.DEBUG || Log.isLoggable("NitroPlayer", Log.DEBUG)

    /**
     * Preferred overload: message lambda is only evaluated when logging is enabled.
     * Use trailing lambda syntax: NitroPlayerLogger.log("Tag") { "msg $value" }
     * The lambda is inlined (no heap allocation) and skipped entirely when disabled.
     */
    inline fun log(
        header: String = "NitroPlayer",
        message: () -> String,
    ) {
        if (isEnabled) {
            Log.d(header, message())
        }
    }

    /**
     * Compatibility overload for existing call sites.
     * Note: the String is evaluated at the call site before this function runs.
     * Migrate to the lambda overload for hot paths.
     */
    fun log(
        header: String = "NitroPlayer",
        message: String,
    ) {
        if (isEnabled) {
            Log.d(header, message)
        }
    }

    private const val NOTE_FILE = "player-engine.log"
    private const val NOTE_MAX_BYTES = 64 * 1024L
    private const val NOTE_KEEP_LINES = 200

    /** Set by the player core, which exists before JS does when the car or a headset starts the process. */
    @Volatile
    var noteContext: Context? = null

    // One thread, so lines land in the order they were noted and the file is never written twice at once
    private val noteExecutor =
        Executors.newSingleThreadExecutor { task -> Thread(task, "NitroPlayerNotes").apply { isDaemon = true } }

    // Only used on the note thread
    private val noteTimeFormat =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }

    /**
     * Keeps one line about a recovery decision in the app's cache folder, in release builds too, so a restart
     * heard in the field can be traced afterwards. Never put an address, a header or a title in [message].
     */
    fun note(message: String) {
        val notedAtMs = System.currentTimeMillis()
        try {
            noteExecutor.execute {
                try {
                    val line = "${noteTimeFormat.format(Date(notedAtMs))} android $message"
                    if (isEnabled) Log.d("NitroPlayer", line)
                    val folder = (noteContext ?: NitroModules.applicationContext)?.cacheDir ?: return@execute
                    val file = File(folder, NOTE_FILE)
                    file.appendText(line + "\n")
                    if (file.length() > NOTE_MAX_BYTES) {
                        file.writeText(file.readLines().takeLast(NOTE_KEEP_LINES).joinToString("\n", postfix = "\n"))
                    }
                } catch (_: Throwable) {
                }
            }
        } catch (_: Throwable) {
        }
    }

    /** Milliseconds as seconds with one decimal, for notes. */
    fun formatSeconds(ms: Long): String = String.format(Locale.US, "%.1f", ms / 1000.0)
}
