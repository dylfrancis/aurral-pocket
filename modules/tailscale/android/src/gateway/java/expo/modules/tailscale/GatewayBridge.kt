package expo.modules.tailscale

import android.content.Context
import android.security.KeyChain
import android.util.Base64
import com.aurral.gateway.Config
import com.aurral.gateway.Gateway
import com.aurral.gateway.Identity
import com.aurral.gateway.RelayConfig
import com.aurral.gateway.RelayListener
import com.aurral.gateway.StatusListener
import java.io.File
import java.security.KeyStore
import java.security.Signature
import java.security.cert.X509Certificate
import javax.crypto.Cipher
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager
import org.json.JSONObject

internal object GatewayBridge {
  /** False when the Go library has no build for this device's ABI. */
  val isAvailable: Boolean by lazy {
    try {
      Gateway.status()
      true
    } catch (error: LinkageError) {
      false
    }
  }

  fun setStatusListener(context: Context, send: (String) -> Unit) {
    if (!isAvailable) return
    go.Seq.setContext(context)
    // Go calls this from its own threads.
    Gateway.setStatusListener(StatusListener { status -> send(status ?: OFF_STATUS) })
  }

  fun clearStatusListener() {
    if (isAvailable) Gateway.setStatusListener(null)
  }

  fun start(context: Context, options: StartOptions): Int {
    if (!isAvailable) throw GatewayUnavailableException()
    go.Seq.setContext(context)
    val config =
      Config().apply {
        tailnet = options.tailnet
        if (options.tailnet) stateDir = stateDirectory(context, options.node).path
        hostname = options.hostname
        controlURL = options.controlURL ?: ""
        authKey = options.authKey ?: ""
        upstream = options.upstream
        port = options.port.toLong()
        verbose = options.verbose
        certificate = options.certificate ?: ""
        // Go reads only the system's roots on Android, so a server behind the user's own CA, as
        // mTLS ones often are, wouldn't be trusted.
        if (options.certificate != null) rootsPEM = trustedRootsPem()
      }
    val identity = options.certificate?.let { KeyChainIdentity(context.applicationContext, it) }
    return Gateway.start(config, identity).toInt()
  }

  fun stop() {
    if (isAvailable) Gateway.stop()
  }

  fun forget(context: Context, controlURL: String?, node: String?) {
    if (isAvailable) Gateway.forget(stateDirectory(context, node).path, controlURL ?: "")
  }

  fun signIn() {
    if (isAvailable) Gateway.signIn()
  }

  fun status(): String = if (isAvailable) Gateway.status() else OFF_STATUS

  /** onBusy runs on Go's threads, with whether a Cast device is fetching through the relay. */
  fun startRelay(context: Context, options: RelayOptions, onBusy: (Boolean) -> Unit): String {
    if (!isAvailable) throw GatewayUnavailableException()
    go.Seq.setContext(context)
    Gateway.setRelayListener(RelayListener { busy -> onBusy(busy) })
    val config =
      RelayConfig().apply {
        peer = options.peer
        origin = options.origin
        headersJSON = JSONObject(options.headers.toMap()).toString()
        port = options.port.toLong()
        // As for the gateway: Go reads only the system's roots on Android.
        if (options.origin.startsWith("https:")) rootsPEM = trustedRootsPem()
      }
    return Gateway.startRelay(config)
  }

  fun relayUrls(urls: List<String>): List<String> {
    if (!isAvailable) throw GatewayUnavailableException()
    return urls.map { Gateway.relayURL(it) }
  }

  fun stopRelay() {
    if (isAvailable) Gateway.stopRelay()
  }

  /** A chosen certificate as JSON for the app: its alias as the id, its name, when it expires. */
  fun describe(context: Context, alias: String): String {
    if (!isAvailable) throw GatewayUnavailableException()
    val described = JSONObject(Gateway.describe(KeyChainIdentity(context.applicationContext, alias).chain()))
    return described.put("id", alias).toString()
  }

  /**
   * One node's keys, in the folder Android never backs up, so a restore onto
   * another phone doesn't bring this phone's node with it.
   */
  private fun stateDirectory(context: Context, node: String?): File =
    File(context.noBackupFilesDir, if (node == null) "tailscale" else "tailscale-$node").apply { mkdirs() }

  /** The roots the app trusts: the system's and the user's, as the network security config says. */
  private fun trustedRootsPem(): String {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    return factory.trustManagers
      .filterIsInstance<X509TrustManager>()
      .flatMap { it.acceptedIssuers.asList() }
      .joinToString("") { pem(it) }
  }
}

private fun pem(certificate: X509Certificate): String =
  "-----BEGIN CERTIFICATE-----\n" +
    Base64.encodeToString(certificate.encoded, Base64.DEFAULT) +
    "-----END CERTIFICATE-----\n"

/**
 * A certificate in Android's key store, which the user picked for the app. The key never leaves
 * the store: the gateway asks for signatures. Go calls this from its own threads, which is where
 * KeyChain has to be read.
 */
private class KeyChainIdentity(private val context: Context, private val alias: String) : Identity {
  override fun chain(): String {
    val chain =
      KeyChain.getCertificateChain(context, alias)
        ?: throw IllegalStateException("The certificate is no longer on this phone.")
    return chain.joinToString("") { pem(it) }
  }

  override fun sign(digest: ByteArray, operation: String): ByteArray {
    val key =
      KeyChain.getPrivateKey(context, alias)
        ?: throw IllegalStateException("The certificate is no longer on this phone.")
    return when (operation) {
      Gateway.SignECDSA -> signature("NONEwithECDSA", key, digest)
      Gateway.SignRSAPKCS1 -> signature("NONEwithRSA", key, digest)
      // The key store treats encrypting with a private key and no padding as a raw signature.
      Gateway.SignRSARaw ->
        Cipher.getInstance("RSA/ECB/NoPadding").run {
          init(Cipher.ENCRYPT_MODE, key)
          doFinal(digest)
        }
      else -> throw IllegalArgumentException("Can't sign as $operation.")
    }
  }

  private fun signature(algorithm: String, key: java.security.PrivateKey, digest: ByteArray): ByteArray =
    Signature.getInstance(algorithm).run {
      initSign(key)
      update(digest)
      sign()
    }
}
