@file:OptIn(UnstableApi::class)

package com.margelo.nitro.nitroplayer.media

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import com.margelo.nitro.nitroplayer.core.NitroPlayerLogger
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Hands web artwork to other apps as content:// URIs. Android Auto and SystemUI fetch an artwork URI themselves,
 * and they may not reach a server the app reaches: VPN apps such as Tailscale's keep Android Auto off the VPN.
 * Here the app fetches the image on its own connection, with the headers registered for its URL, and hands over
 * the file. Only URIs the app signed are served, so other apps can't make it fetch an address of their own.
 */
class NitroArtworkProvider : ContentProvider() {
    companion object {
        private const val PATH = "artwork"
        private const val PARAM_URL = "u"
        private const val PARAM_SIGNATURE = "s"
        private const val PREFS_NAME = "NitroPlayerArtwork"
        private const val KEY_SECRET = "secret"
        private const val CACHE_FOLDER = "nitro-artwork"
        private const val MAX_CACHED_FILES = 300
        private const val MAX_BYTES = 20L * 1024 * 1024

        @Volatile
        private var secret: ByteArray? = null

        // One fetch per URL at a time, so a cover the notification is loading isn't fetched again for the car
        private val locks = Array(16) { Any() }

        /** A content:// URI for a web artwork URL. Any other URI, such as android.resource://, stays as it is. */
        fun shareableUri(
            context: Context,
            url: String?,
        ): Uri? {
            if (url.isNullOrEmpty()) return null
            val uri = Uri.parse(url)
            val scheme = uri.scheme?.lowercase()
            if (scheme != "http" && scheme != "https") return uri
            return Uri
                .Builder()
                .scheme("content")
                .authority("${context.packageName}.nitroplayer.artwork")
                .path(PATH)
                .appendQueryParameter(PARAM_URL, url)
                .appendQueryParameter(PARAM_SIGNATURE, sign(context, url))
                .build()
        }

        private fun sign(
            context: Context,
            url: String,
        ): String {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(secret(context), "HmacSHA256"))
            return Base64.encodeToString(mac.doFinal(url.toByteArray()), Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        }

        // Kept across restarts: SystemUI holds the resume card's URI from before a reboot
        private fun secret(context: Context): ByteArray {
            secret?.let { return it }
            synchronized(this) {
                secret?.let { return it }
                val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val key =
                    prefs.getString(KEY_SECRET, null)?.let { Base64.decode(it, Base64.NO_WRAP) }
                        ?: ByteArray(32).also {
                            SecureRandom().nextBytes(it)
                            prefs.edit().putString(KEY_SECRET, Base64.encodeToString(it, Base64.NO_WRAP)).apply()
                        }
                secret = key
                return key
            }
        }
    }

    private val dataSourceFactory by lazy { AuthAwareHttpDataSourceFactory() }

    override fun onCreate(): Boolean = true

    override fun getType(uri: Uri): String = "image/*"

    override fun openFile(
        uri: Uri,
        mode: String,
    ): ParcelFileDescriptor {
        val context = context ?: throw FileNotFoundException("No context")
        if (mode != "r") throw FileNotFoundException("Artwork is read-only")
        val url = uri.getQueryParameter(PARAM_URL)
        val signature = uri.getQueryParameter(PARAM_SIGNATURE)
        if (url == null || signature == null ||
            !MessageDigest.isEqual(sign(context, url).toByteArray(), signature.toByteArray())
        ) {
            throw FileNotFoundException("Unknown artwork")
        }
        return ParcelFileDescriptor.open(cachedFile(context, url), ParcelFileDescriptor.MODE_READ_ONLY)
    }

    private fun cachedFile(
        context: Context,
        url: String,
    ): File {
        val folder = File(context.cacheDir, CACHE_FOLDER).apply { mkdirs() }
        val name = MessageDigest.getInstance("SHA-256").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }
        val file = File(folder, name)
        synchronized(locks[(name.hashCode() and Int.MAX_VALUE) % locks.size]) {
            if (file.length() > 0) {
                file.setLastModified(System.currentTimeMillis())
                return file
            }
            download(url, file)
        }
        prune(folder)
        return file
    }

    private fun download(
        url: String,
        file: File,
    ) {
        val partial = File(file.parentFile, "${file.name}.part")
        val dataSource = dataSourceFactory.createDataSource()
        try {
            dataSource.open(DataSpec(Uri.parse(url)))
            var total = 0L
            partial.outputStream().use { out ->
                val buffer = ByteArray(16 * 1024)
                while (true) {
                    val read = dataSource.read(buffer, 0, buffer.size)
                    if (read == C.RESULT_END_OF_INPUT) break
                    total += read
                    if (total > MAX_BYTES) throw IOException("Artwork is over $MAX_BYTES bytes")
                    out.write(buffer, 0, read)
                }
            }
            if (total == 0L) throw IOException("Artwork is empty")
            if (!partial.renameTo(file)) throw IOException("Couldn't keep the artwork")
        } catch (e: Exception) {
            partial.delete()
            NitroPlayerLogger.log("ArtworkProvider") { "Artwork fetch failed: ${e.javaClass.simpleName}" }
            throw FileNotFoundException("Artwork unavailable").apply { initCause(e) }
        } finally {
            try {
                dataSource.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun prune(folder: File) {
        val files = folder.listFiles { file -> !file.name.endsWith(".part") } ?: return
        if (files.size <= MAX_CACHED_FILES) return
        files.sortedBy { it.lastModified() }.take(files.size - MAX_CACHED_FILES).forEach { it.delete() }
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor? = null

    override fun insert(
        uri: Uri,
        values: ContentValues?,
    ): Uri? = null

    override fun update(
        uri: Uri,
        values: ContentValues?,
        selection: String?,
        selectionArgs: Array<out String>?,
    ): Int = 0

    override fun delete(
        uri: Uri,
        selection: String?,
        selectionArgs: Array<out String>?,
    ): Int = 0
}
