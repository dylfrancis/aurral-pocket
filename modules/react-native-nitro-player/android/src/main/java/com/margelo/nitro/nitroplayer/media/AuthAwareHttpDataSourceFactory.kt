package com.margelo.nitro.nitroplayer.media

import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import com.margelo.nitro.nitroplayer.core.NitroPlayerLogger
import com.margelo.nitro.nitroplayer.core.STREAM_CACHE_KEY
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource

/**
 * HTTP [DataSource.Factory] that injects per-URL request headers (e.g. `Authorization`)
 * into ExoPlayer's HTTP requests, enabling playback from authenticated endpoints.
 *
 * Headers are registered per effective URL via [setHeadersForUrl] during MediaItem
 * construction and applied through a [ResolvingDataSource] just before each request opens.
 *
 * The registry is a synchronized LRU map because it is written on the player thread but
 * read on ExoPlayer's loader threads.
 */
@UnstableApi
class AuthAwareHttpDataSourceFactory : DataSource.Factory {
    private val factory =
        ResolvingDataSource.Factory(
            DefaultHttpDataSource
                .Factory()
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15_000)
                .setReadTimeoutMs(15_000)
                .setTransferListener(StreamTransferListener),
            ResolvingDataSource.Resolver { dataSpec ->
                checkStreamMark(dataSpec)
                val headers = headersMap[dataSpec.uri.toString()]
                if (headers.isNullOrEmpty()) dataSpec else dataSpec.withAdditionalHeaders(headers)
            },
        )

    override fun createDataSource(): DataSource = factory.createDataSource()

    companion object {
        // LRU-bounded: rotating signed URLs would otherwise add an entry per
        // playback for the process lifetime (destroy() has no callers today)
        private const val MAX_HEADER_ENTRIES = 500

        private val headersMap: MutableMap<String, Map<String, String>> =
            java.util.Collections.synchronizedMap(
                object : LinkedHashMap<String, Map<String, String>>(16, 0.75f, true) {
                    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Map<String, String>>) =
                        size > MAX_HEADER_ENTRIES
                },
            )

        fun setHeadersForUrl(url: String, headers: Map<String, String>) {
            headersMap[url] = headers
        }

        // Converted streams by address, with the bytes their latest request delivered. A second way to know a
        // stream and how far it got, beside the mark on its media item, which depends on ExoPlayer carrying it.
        private const val MAX_STREAM_ENTRIES = 64

        private val streams: MutableMap<String, LongArray> =
            object : LinkedHashMap<String, LongArray>(16, 0.75f, true) {
                override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, LongArray>) = size > MAX_STREAM_ENTRIES
            }

        @Volatile private var missingMarkNoted = false

        /** Called as a converted stream's media item is built. */
        fun markStream(url: String) {
            synchronized(streams) { if (!streams.containsKey(url)) streams[url] = LongArray(1) }
        }

        fun isStream(dataSpec: DataSpec): Boolean = synchronized(streams) { streams.containsKey(dataSpec.uri.toString()) }

        /** Bytes the latest request for this stream delivered, 0 for anything else. */
        fun streamBytesDelivered(dataSpec: DataSpec): Long = synchronized(streams) { streams[dataSpec.uri.toString()]?.get(0) ?: 0L }

        // Runs as a request opens: a stream's request without the mark means ExoPlayer no longer carries it there
        private fun checkStreamMark(dataSpec: DataSpec) {
            if (missingMarkNoted || dataSpec.key == STREAM_CACHE_KEY || !isStream(dataSpec)) return
            missingMarkNoted = true
            NitroPlayerLogger.note("stream request came without its mark: streams are now told by address")
        }

        private object StreamTransferListener : TransferListener {
            override fun onTransferInitializing(
                source: DataSource,
                dataSpec: DataSpec,
                isNetwork: Boolean,
            ) = Unit

            override fun onTransferStart(
                source: DataSource,
                dataSpec: DataSpec,
                isNetwork: Boolean,
            ) {
                synchronized(streams) { streams[dataSpec.uri.toString()]?.set(0, 0L) }
            }

            override fun onBytesTransferred(
                source: DataSource,
                dataSpec: DataSpec,
                isNetwork: Boolean,
                bytesTransferred: Int,
            ) {
                synchronized(streams) { streams[dataSpec.uri.toString()]?.let { it[0] += bytesTransferred.toLong() } }
            }

            override fun onTransferEnd(
                source: DataSource,
                dataSpec: DataSpec,
                isNetwork: Boolean,
            ) = Unit
        }

        /** Releases all registered headers. Call when the player is torn down. */
        fun clear() {
            headersMap.clear()
        }
    }
}
