package expo.modules.shazam

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import com.shazam.shazamkit.AudioSampleRateInHz
import com.shazam.shazamkit.DeveloperToken
import com.shazam.shazamkit.DeveloperTokenProvider
import com.shazam.shazamkit.MatchResult
import com.shazam.shazamkit.ShazamKit
import com.shazam.shazamkit.ShazamKitResult
import com.shazam.shazamkit.StreamingSession
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicBoolean

class ShazamModule : Module() {
  // A failure in one listen must not end the scope for the next, and an
  // exception no one catches on a coroutine ends the app.
  private val scope =
    CoroutineScope(
      SupervisorJob() + Dispatchers.IO +
        CoroutineExceptionHandler { _, error ->
          emitError("error", error.message ?: "Listening failed")
        },
    )

  /** One listen, from making the session to releasing the microphone. */
  @Volatile
  private var listenJob: Job? = null

  override fun definition() = ModuleDefinition {
    Name("Shazam")

    Events("onMatch", "onNoMatch", "onError", "onLevel")

    AsyncFunction("startListening") { developerToken: String?, promise: Promise ->
      startListening(developerToken, promise)
    }

    // Waits for the microphone to be let go, but not for a session that is
    // still being made over a slow network: that one ends when it arrives.
    AsyncFunction("stopListening") Coroutine { ->
      val job = listenJob
      job?.cancel()
      withTimeoutOrNull(STOP_WAIT_MS) { job?.join() }
      Unit
    }

    OnDestroy {
      scope.cancel()
    }
  }

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Resolves once the microphone is on, or the listen has ended without it. */
  private fun startListening(developerToken: String?, promise: Promise) {
    if (developerToken.isNullOrBlank()) {
      emitError("token", "Missing Shazam developer token")
      promise.resolve(null)
      return
    }

    if (
      ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
      PackageManager.PERMISSION_GRANTED
    ) {
      listen(developerToken, promise)
      return
    }

    val permissions = appContext.permissions
    if (permissions == null) {
      emitError("permission", "Microphone permission denied")
      promise.resolve(null)
      return
    }
    permissions.askForPermissions(
      { result ->
        if (result[Manifest.permission.RECORD_AUDIO]?.status == PermissionsStatus.GRANTED) {
          listen(developerToken, promise)
        } else {
          emitError("permission", "Microphone permission denied")
          promise.resolve(null)
        }
      },
      Manifest.permission.RECORD_AUDIO,
    )
  }

  @Synchronized
  private fun listen(developerToken: String, promise: Promise) {
    if (listenJob?.isActive == true) {
      promise.resolve(null)
      return
    }

    val settled = AtomicBoolean(false)
    val settle = { if (settled.compareAndSet(false, true)) promise.resolve(null) }

    val tokenProvider = object : DeveloperTokenProvider {
      override fun provideDeveloperToken() = DeveloperToken(developerToken)
    }

    listenJob = scope.launch {
      try {
        val catalog = ShazamKit.createShazamCatalog(tokenProvider)
        val sessionResult = ShazamKit.createStreamingSession(
          catalog,
          AudioSampleRateInHz.SAMPLE_RATE_44100,
          READ_BUFFER_SIZE,
        )
        // A stop can arrive while the session is being made.
        ensureActive()
        when (sessionResult) {
          is ShazamKitResult.Success -> record(sessionResult.data, settle)
          is ShazamKitResult.Failure ->
            emitError(
              "unavailable",
              sessionResult.reason.message ?: "Could not start ShazamKit",
            )
        }
      } finally {
        settle()
      }
    }
  }

  /** Returns once the listen is over, with the microphone released. */
  private suspend fun record(session: StreamingSession, onStarted: () -> Unit) = coroutineScope {
    val bufferSize = maxOf(
      AudioRecord.getMinBufferSize(
        SAMPLE_RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
      ),
      READ_BUFFER_SIZE,
    )
    val recorder = AudioRecord(
      MediaRecorder.AudioSource.UNPROCESSED,
      SAMPLE_RATE,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
      bufferSize,
    )
    // Released here, by the one thread that reads it: releasing a recorder
    // another thread is still reading from can crash in native code.
    try {
      // Another app holding the microphone leaves the recorder unusable.
      if (recorder.state != AudioRecord.STATE_INITIALIZED) {
        emitError("unavailable", "Could not open the microphone")
        return@coroutineScope
      }
      // Before the first sound goes in, so no answer is missed.
      val results = launch { observeResults(session) }
      recorder.startRecording()
      onStarted()

      val buffer = ByteArray(bufferSize)
      while (isActive && results.isActive) {
        val read = recorder.read(buffer, 0, buffer.size)
        if (read < 0) {
          emitError("error", "The microphone stopped recording")
          break
        }
        if (read > 0) {
          session.matchStream(buffer, read, System.currentTimeMillis())
          emitLevel(buffer, read)
        }
      }
    } finally {
      coroutineContext.cancelChildren()
      runCatching {
        if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop()
      }
      recorder.release()
    }
  }

  /** Returns at the first answer: one is enough, and the read loop ends with it. */
  private suspend fun observeResults(session: StreamingSession) {
    when (val result = session.recognitionResults().first()) {
      is MatchResult.Match -> {
        val item = result.matchedMediaItems.firstOrNull()
        if (item == null) {
          sendEvent("onNoMatch")
        } else {
          sendEvent(
            "onMatch",
            mapOf(
              "match" to mapOf(
                "title" to (item.title ?: ""),
                "artist" to item.artist,
                "album" to null,
                "artworkUrl" to item.artworkURL?.toString(),
                "appleMusicUrl" to item.appleMusicURL?.toString(),
                "isrc" to item.isrc,
                "shazamId" to item.shazamID,
              ),
            ),
          )
        }
      }
      is MatchResult.NoMatch -> sendEvent("onNoMatch")
      is MatchResult.Error -> emitError("error", result.exception.message ?: "Match failed")
    }
  }

  /** RMS of the PCM16 buffer mapped from ~-50 dBFS…0 dBFS onto 0…1 for the UI. */
  private fun emitLevel(buffer: ByteArray, bytesRead: Int) {
    val sampleCount = bytesRead / 2
    if (sampleCount <= 0) return

    var sumSquares = 0.0
    var i = 0
    while (i < bytesRead - 1) {
      // little-endian 16-bit sample → normalised to [-1, 1]
      val sample = (buffer[i].toInt() and 0xFF or (buffer[i + 1].toInt() shl 8)) / 32768.0
      sumSquares += sample * sample
      i += 2
    }
    val rms = kotlin.math.sqrt(sumSquares / sampleCount)
    val db = 20 * kotlin.math.log10(maxOf(rms, 1e-7))
    val level = ((db + 50) / 50).coerceIn(0.0, 1.0)
    sendEvent("onLevel", mapOf("level" to level))
  }

  private fun emitError(code: String, message: String) {
    sendEvent("onError", mapOf("code" to code, "message" to message))
  }

  companion object {
    private const val SAMPLE_RATE = 44100
    private const val READ_BUFFER_SIZE = 8192
    private const val STOP_WAIT_MS = 1_000L
  }
}
