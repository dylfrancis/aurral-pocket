import ExpoModulesCore
import GoogleCast

/// The audio engine owns the Cast session. This lists the devices, picks one
/// and sets its volume. Every Cast SDK call has to be on the main thread.
public final class CastDevicesModule: Module {
  private lazy var watcher = CastWatcher { [weak self] network in
    self?.sendEvent("onChange", network)
  }

  public func definition() -> ModuleDefinition {
    Name("CastDevices")

    Events("onChange")

    AsyncFunction("start") {
      try self.watcher.start()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.watcher.stop()
    }.runOnQueue(.main)

    AsyncFunction("stopDiscovery") {
      self.watcher.stopDiscovery()
    }.runOnQueue(.main)

    AsyncFunction("connect") { (id: String, promise: Promise) in
      self.watcher.connect(to: id) { promise.resolve($0) }
    }.runOnQueue(.main)

    AsyncFunction("setVolume") { (volume: Float) in
      self.watcher.setVolume(volume)
    }.runOnQueue(.main)

    // The Cast SDK outlives this module and would keep calling its watcher.
    OnDestroy {
      let watcher = self.watcher
      DispatchQueue.main.async { watcher.destroy() }
    }
  }
}

private final class CastWatcher: NSObject, GCKDiscoveryManagerListener, GCKSessionManagerListener {
  private struct Attempt {
    let device: GCKDevice
    let done: (Bool) -> Void
    /// The SDK starts no session while another one is up.
    var waitsForEnd: Bool
    let timeout: DispatchWorkItem
  }

  private static let connectTimeout: TimeInterval = 20

  private let onChange: ([String: Any?]) -> Void
  private var isWatching = false
  private var hearsSessions = false
  private var attempt: Attempt?

  init(onChange: @escaping ([String: Any?]) -> Void) {
    self.onChange = onChange
  }

  /// Nil until the engine has started Cast.
  private var context: GCKCastContext? {
    GCKCastContext.isSharedInstanceInitialized() ? GCKCastContext.sharedInstance() : nil
  }

  /// Throws rather than watch nothing: the sheet would wait for devices that
  /// can never be reported.
  func start() throws {
    guard let context else {
      throw Exception(name: "CastNotStarted", description: "Google Cast hasn't been started.")
    }
    guard !isWatching else { return }
    isWatching = true
    context.discoveryManager.add(self)
    if !context.discoveryManager.discoveryActive { context.discoveryManager.startDiscovery() }
    if !hearsSessions {
      hearsSessions = true
      context.sessionManager.add(self)
    }
    emit()
  }

  func stop() {
    guard isWatching else { return }
    isWatching = false
    context?.discoveryManager.remove(self)
  }

  func stopDiscovery() {
    context?.discoveryManager.stopDiscovery()
  }

  func destroy() {
    stop()
    finish(false)
    guard hearsSessions else { return }
    hearsSessions = false
    context?.sessionManager.remove(self)
  }

  func connect(to id: String, done: @escaping (Bool) -> Void) {
    finish(false)
    guard let context, let device = devices(in: context).first(where: { $0.deviceID == id }) else {
      return done(false)
    }
    let timeout = DispatchWorkItem { [weak self] in self?.finish(false) }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.connectTimeout, execute: timeout)
    let sessions = context.sessionManager
    let waitsForEnd = isSuspended(sessions)
      || (sessions.currentSession != nil && sessions.endSessionAndStopCasting(true))
    attempt = Attempt(device: device, done: done, waitsForEnd: waitsForEnd, timeout: timeout)
    if !waitsForEnd { startSession() }
  }

  /// The SDK never finishes ending a suspended session, and then starts no other. It's ended once it has resumed.
  private func isSuspended(_ sessions: GCKSessionManager) -> Bool {
    sessions.currentSession?.connectionState == .disconnected
  }

  func setVolume(_ volume: Float) {
    context?.sessionManager.currentCastSession?.setDeviceVolume(volume)
  }

  private func startSession() {
    guard let attempt else { return }
    if context?.sessionManager.startSession(with: attempt.device) != true { finish(false) }
  }

  private func finish(_ connected: Bool) {
    guard let ended = attempt else { return }
    attempt = nil
    ended.timeout.cancel()
    ended.done(connected)
  }

  private func devices(in context: GCKCastContext) -> [GCKDevice] {
    let discovery = context.discoveryManager
    return (0..<discovery.deviceCount).map { discovery.device(at: $0) }
  }

  private func emit() {
    guard isWatching, let context else { return }
    let session = context.sessionManager.currentCastSession
    let current = session?.device.deviceID
    onChange([
      "devices": devices(in: context).map { device -> [String: Any] in
        [
          "id": device.deviceID,
          "name": device.friendlyName ?? device.modelName ?? "Cast device",
          "kind": Self.kind(of: device),
          "connected": device.deviceID == current,
        ]
      },
      "volume": session.map { Double($0.currentDeviceVolume) },
    ])
  }

  private static func kind(of device: GCKDevice) -> String {
    switch device.type {
    case .speakerGroup: return "group"
    case .speaker: return "speaker"
    default: return device.hasCapabilities(.videoOut) ? "tv" : "speaker"
    }
  }

  // MARK: - GCKDiscoveryManagerListener

  func didUpdateDeviceList() { emit() }

  // MARK: - GCKSessionManagerListener

  func sessionManager(_ sessionManager: GCKSessionManager, didStart session: GCKSession) {
    finish(true)
    emit()
  }

  func sessionManager(_ sessionManager: GCKSessionManager, didResumeSession session: GCKSession) {
    emit()
    // Once the engine has seen it resume.
    if attempt?.waitsForEnd == true {
      DispatchQueue.main.async { sessionManager.endSessionAndStopCasting(true) }
    }
  }

  func sessionManager(
    _ sessionManager: GCKSessionManager, didFailToStart session: GCKSession, withError error: Error
  ) {
    finish(false)
    emit()
  }

  func sessionManager(
    _ sessionManager: GCKSessionManager, didEnd session: GCKSession, withError error: Error?
  ) {
    emit()
    guard attempt?.waitsForEnd == true else { return }
    attempt?.waitsForEnd = false
    // Once the SDK is done ending this one.
    DispatchQueue.main.async { self.startSession() }
  }

  func sessionManager(
    _ sessionManager: GCKSessionManager, castSession session: GCKCastSession,
    didReceiveDeviceVolume volume: Float, muted: Bool
  ) {
    emit()
  }
}
