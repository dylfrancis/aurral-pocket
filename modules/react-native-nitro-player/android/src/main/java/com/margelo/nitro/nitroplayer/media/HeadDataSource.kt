package com.margelo.nitro.nitroplayer.media

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpUtil
import androidx.media3.datasource.TransferListener
import com.google.common.net.HttpHeaders
import com.margelo.nitro.nitroplayer.core.NitroPlayerLogger
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.text.ParseException
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * A stream's first [bytes], kept on the phone by the app. The server's file is the one they came from if it's as long
 * and last changed by [since], in milliseconds.
 */
class TrackHead(
    val path: String,
    val bytes: Long,
    val totalBytes: Long,
    @Volatile var since: Long,
)

/** The server's file isn't the one the head came from anymore, so the song has to load again without it. */
class StaleHeadException : IOException("the server's file changed since its head was kept")

/**
 * Reads a stream's first bytes from the phone and the rest from the server, so a song starts at once while the server
 * is still being asked. Streams with no head registered pass straight through.
 *
 * The server makes its copies of a file again now and then, with a new date and the same bytes. So a later date alone
 * doesn't end it: the file's first bytes are compared, which hold the length and checksum of a FLAC's audio or the
 * index of an MP4's.
 */
@UnstableApi
class HeadDataSource(
    private val upstreamFactory: DataSource.Factory,
) : DataSource {
    class Factory(
        private val upstreamFactory: DataSource.Factory,
    ) : DataSource.Factory {
        override fun createDataSource(): DataSource = HeadDataSource(upstreamFactory)
    }

    private val upstream = upstreamFactory.createDataSource()
    private var head: TrackHead? = null
    private var file: RandomAccessFile? = null
    private var spec: DataSpec? = null
    private var position = 0L
    private var end = 0L
    private var restOpened = false

    override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

    override fun open(dataSpec: DataSpec): Long {
        val head = headForUrl(dataSpec.uri.toString()) ?: return upstream.open(dataSpec)
        if (dataSpec.position > head.totalBytes) {
            throw DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE)
        }
        this.head = head
        spec = dataSpec
        position = dataSpec.position
        end = if (dataSpec.length == C.LENGTH_UNSET.toLong()) head.totalBytes else minOf(position + dataSpec.length, head.totalBytes)
        if (position < head.bytes) {
            file = RandomAccessFile(head.path, "r").apply { seek(position) }
        } else if (position < end) {
            openRest(head)
        }
        return end - position
    }

    override fun read(
        buffer: ByteArray,
        offset: Int,
        length: Int,
    ): Int {
        val head = head ?: return upstream.read(buffer, offset, length)
        if (length == 0) return 0
        if (position >= end) return C.RESULT_END_OF_INPUT
        val read =
            if (position < head.bytes) {
                val wanted = minOf(length.toLong(), head.bytes - position, end - position).toInt()
                file!!.read(buffer, offset, wanted).also { if (it < 0) throw IOException("head cut short") }
            } else {
                if (!restOpened) openRest(head)
                upstream.read(buffer, offset, length)
            }
        if (read > 0) position += read
        return read
    }

    private fun openRest(head: TrackHead) {
        val spec = spec!!
        restOpened = true
        upstream.open(spec.subrange(position - spec.position))
        if (isSameFile(head, spec.uri)) return
        NitroPlayerLogger.note("head out of date, dropped: at=$position of=${head.totalBytes}")
        setHeadForUrl(spec.uri.toString(), null)
        // The app finds it gone and forgets it
        File(head.path).delete()
        throw StaleHeadException()
    }

    private fun isSameFile(
        head: TrackHead,
        uri: Uri,
    ): Boolean {
        val total =
            HttpUtil.getDocumentSize(responseHeader(HttpHeaders.CONTENT_RANGE)).takeIf { it != C.LENGTH_UNSET.toLong() }
                ?: responseHeader(HttpHeaders.CONTENT_LENGTH)?.toLongOrNull()
        if (total != head.totalBytes) return false
        val changedAt = responseHeader(HttpHeaders.LAST_MODIFIED)?.let(::parseHttpDate)
        if (changedAt != null && changedAt <= head.since) return true
        if (!startsLike(head, uri)) return false
        if (changedAt != null) head.since = changedAt
        return true
    }

    private fun responseHeader(name: String): String? =
        upstream.responseHeaders.entries
            .firstOrNull { it.key.equals(name, ignoreCase = true) }
            ?.value
            ?.firstOrNull()

    /** Whether the server's file starts with the head's first bytes. */
    private fun startsLike(
        head: TrackHead,
        uri: Uri,
    ): Boolean {
        val kept = ByteArray(minOf(head.bytes, COMPARED_BYTES).toInt())
        RandomAccessFile(head.path, "r").use { it.readFully(kept) }
        val served = ByteArray(kept.size)
        val source = upstreamFactory.createDataSource()
        try {
            source.open(DataSpec(uri, 0, served.size.toLong()))
            var read = 0
            while (read < served.size) {
                val count = source.read(served, read, served.size - read)
                if (count == C.RESULT_END_OF_INPUT) return false
                read += count
            }
        } finally {
            source.close()
        }
        return kept.contentEquals(served)
    }

    override fun getUri(): Uri? = upstream.uri ?: spec?.uri

    override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

    override fun close() {
        head = null
        spec = null
        restOpened = false
        try {
            file?.close()
        } finally {
            file = null
            upstream.close()
        }
    }

    companion object {
        private const val COMPARED_BYTES = 256 * 1024L

        // LRU-bounded like the headers, see AuthAwareHttpDataSourceFactory
        private const val MAX_HEAD_ENTRIES = 500

        private val heads: MutableMap<String, TrackHead> =
            java.util.Collections.synchronizedMap(
                object : LinkedHashMap<String, TrackHead>(16, 0.75f, true) {
                    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, TrackHead>) = size > MAX_HEAD_ENTRIES
                },
            )

        /** Null when the app has no head for the stream anymore. */
        fun setHeadForUrl(
            url: String,
            head: TrackHead?,
        ) {
            if (head == null) heads.remove(url) else heads[url] = head
        }

        /** A head whose file is gone, as when the system clears the cache folder for room, is no head. */
        private fun headForUrl(url: String): TrackHead? = heads[url]?.takeIf { File(it.path).exists() }

        private fun parseHttpDate(value: String): Long? =
            try {
                SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US)
                    .apply { timeZone = TimeZone.getTimeZone("GMT") }
                    .parse(value)
                    ?.time
            } catch (_: ParseException) {
                null
            }

        /** Releases all registered heads. Call when the player is torn down. */
        fun clear() {
            heads.clear()
        }
    }
}
