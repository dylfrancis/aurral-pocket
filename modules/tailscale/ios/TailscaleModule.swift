import ExpoModulesCore
import UIKit
#if canImport(Gateway)
import Gateway
#endif

struct StartOptions: Record {
  /// Through the app's own Tailscale node, or straight over the network.
  @Field var tailnet: Bool = true
  @Field var upstream: String = ""
  @Field var node: String?
  @Field var hostname: String = "aurral-pocket"
  @Field var controlURL: String?
  @Field var authKey: String?
  @Field var port: Int = 0
  @Field var verbose: Bool = false
  /// A client certificate ClientCertificateModule kept, for mTLS.
  @Field var certificate: String?
}

#if canImport(Gateway)
/// Go calls this from its own threads.
private final class StatusRelay: NSObject, GatewayStatusListenerProtocol {
  private let send: (String) -> Void

  init(send: @escaping (String) -> Void) {
    self.send = send
  }

  func onStatus(_ statusJSON: String?) {
    send(statusJSON ?? #"{"state":"Off"}"#)
  }
}
#endif

/// The loopback gateway, which reaches the server over the app's own Tailscale
/// node or with a client certificate. Built without Gateway.xcframework
/// (scripts/build-tailscale-gateway.sh), it reports Tailscale unavailable
/// instead of failing to compile.
public final class TailscaleModule: Module {
  #if canImport(Gateway)
  private var relay: StatusRelay?
  #endif
  private var foregroundObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("Tailscale")

    Constant("isAvailable") { Self.isAvailable }

    Events("onStatus")

    OnCreate {
      self.startRelaying()
    }

    OnDestroy {
      if let foregroundObserver = self.foregroundObserver {
        NotificationCenter.default.removeObserver(foregroundObserver)
      }
      #if canImport(Gateway)
      GatewaySetStatusListener(nil)
      #endif
    }

    AsyncFunction("start") { (options: StartOptions) -> Int in
      try Self.start(options)
    }

    AsyncFunction("stop") {
      try Self.stop()
    }

    AsyncFunction("forget") { (controlURL: String?, node: String?) in
      try Self.forget(controlURL: controlURL, node: node)
    }

    AsyncFunction("signIn") {
      try Self.signIn()
    }

    // Not a synchronous function: the gateway answers under a lock that a
    // start holds for as long as it takes, which would stop the JS thread.
    AsyncFunction("getStatus") { () -> String in
      Self.status()
    }
  }

  private func startRelaying() {
    #if canImport(Gateway)
    let relay = StatusRelay { [weak self] status in
      self?.sendEvent("onStatus", ["status": status])
    }
    self.relay = relay
    GatewaySetStatusListener(relay)
    // iOS can take the loopback port while the app is suspended. The check
    // waits on a lock a start can hold and on a connection to the port, so
    // it stays off the main thread.
    foregroundObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.willEnterForegroundNotification,
      object: nil,
      queue: nil
    ) { _ in
      DispatchQueue.global(qos: .userInitiated).async {
        GatewayCheckListener()
      }
    }
    #endif
  }

  /// One node's keys. Out of backups, so a restore onto another phone doesn't
  /// bring this phone's node with it.
  private static func stateDirectory(node: String?) throws -> URL {
    var directory = try FileManager.default
      .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent(node.map { "Tailscale-\($0)" } ?? "Tailscale", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try directory.setResourceValues(values)
    return directory
  }

  #if canImport(Gateway)
  static let isAvailable = true

  private static func start(_ options: StartOptions) throws -> Int {
    let config = GatewayConfig()
    config.tailnet = options.tailnet
    if options.tailnet {
      config.stateDir = try stateDirectory(node: options.node).path
    }
    config.hostname = options.hostname
    config.controlURL = options.controlURL ?? ""
    config.authKey = options.authKey ?? ""
    config.upstream = options.upstream
    config.port = options.port
    config.verbose = options.verbose
    config.certificate = options.certificate ?? ""
    let identity = options.certificate.map { ClientCertificateStore.identity(id: $0) }
    var port = 0
    var error: NSError?
    guard GatewayStart(config, identity, &port, &error) else {
      throw gatewayException(error)
    }
    return port
  }

  private static func stop() throws {
    var error: NSError?
    guard GatewayStop(&error) else { throw gatewayException(error) }
  }

  private static func forget(controlURL: String?, node: String?) throws {
    var error: NSError?
    guard GatewayForget(try stateDirectory(node: node).path, controlURL ?? "", &error) else {
      throw gatewayException(error)
    }
  }

  private static func signIn() throws {
    var error: NSError?
    guard GatewaySignIn(&error) else { throw gatewayException(error) }
  }

  private static func status() -> String {
    GatewayStatus()
  }
  #else
  static let isAvailable = false

  private static func start(_ options: StartOptions) throws -> Int {
    throw gatewayException(nil)
  }

  private static func stop() throws {}

  private static func forget(controlURL: String?, node: String?) throws {}

  private static func signIn() throws {}

  private static func status() -> String {
    #"{"state":"Off"}"#
  }
  #endif
}

private func gatewayException(_ error: NSError?) -> Exception {
  Exception(
    name: "GatewayException",
    description: error?.localizedDescription ?? "Tailscale isn't built into this copy of Aurral Pocket."
  )
}
