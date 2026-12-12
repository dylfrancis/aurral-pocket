package expo.modules.tailscale

import android.content.Context
import android.net.Uri
import android.security.KeyChain
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Client certificates for servers that ask for one (mTLS), from the ones installed under Settings ›
 * Security. Android's key store keeps each, and the app keeps only its alias.
 */
class ClientCertificateModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() =
    ModuleDefinition {
      Name("ClientCertificates")

      Constant("isAvailable") { GatewayBridge.isAvailable }

      // Android's own "Choose certificate" dialog. Resolves with the certificate as JSON (id, name,
      // expiresAt), or null when the user picked none.
      AsyncFunction("choose") { serverUrl: String, promise: Promise ->
        val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
        KeyChain.choosePrivateKeyAlias(
          activity,
          { alias ->
            // Called on a thread of its own, where the key store can be read.
            if (alias == null) {
              promise.resolve(null)
              return@choosePrivateKeyAlias
            }
            try {
              promise.resolve(GatewayBridge.describe(context, alias))
            } catch (error: Exception) {
              promise.reject(CertificateUnreadableException(error))
            }
          },
          arrayOf("RSA", "EC"),
          null,
          Uri.parse(serverUrl),
          null,
        )
      }

      // The system's store keeps the certificates, so there's nothing of the app's to delete.
      AsyncFunction("prune") { _: List<String> -> }
    }
}

internal class CertificateUnreadableException(cause: Throwable) :
  CodedException(cause.message ?: "The certificate couldn't be read.", cause)
