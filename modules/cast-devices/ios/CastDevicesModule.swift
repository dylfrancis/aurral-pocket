import Darwin
import Foundation
import ExpoModulesCore
import GoogleCast

/// The audio engine owns the Cast session. This lists the devices, picks one
/// and sets its volume. Every Cast SDK call has to be on the main thread.
public final class CastDevicesModule: Module {
  private var wifiSearch: Operation?
  private var bonjour: BonjourSearch?
  private lazy var watcher = CastWatcher { [weak self] network in
    self?.sendEvent("onChange", network)
  }

  public func definition() -> ModuleDefinition {
    Name("CastDevices")

    Events("onChange")

    AsyncFunction("discoverBonjour") { (types: [String], promise: Promise) in
      self.bonjour?.finish()
      let search = BonjourSearch()
      self.bonjour = search
      search.start(types) { promise.resolve($0) }
    }.runOnQueue(.main)

    AsyncFunction("stopBonjour") {
      self.bonjour?.finish()
      self.bonjour = nil
    }.runOnQueue(.main)

    OnAppEntersBackground {
      self.bonjour?.finish()
      self.wifiSearch?.cancel()
    }

    AsyncFunction("discoverDlna") { (host: String, requests: [String], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        promise.resolve(discoverRenderers([host], requests: requests))
      }
    }

    AsyncFunction("discoverWifiDlna") { (_: [String], promise: Promise) in
      self.wifiSearch?.cancel()
      let search = Operation()
      self.wifiSearch = search
      DispatchQueue.global(qos: .utility).async {
        guard let wifi = wifiNetwork() else {
          promise.reject("ERR_DLNA_WIFI", "Connect to Wi-Fi to find DLNA devices.")
          return
        }
        let hosts = rendererHosts(wifi.address, wifi.mask)
        let locations = discoverRenderers(hosts, interface: wifi.index, cancelled: { search.isCancelled })
        promise.resolve(locations)
      }
    }.runOnQueue(.main)

    AsyncFunction("stopWifiDlna") {
      self.wifiSearch?.cancel()
      self.wifiSearch = nil
    }.runOnQueue(.main)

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
      self.wifiSearch?.cancel()
      let watcher = self.watcher
      let bonjour = self.bonjour
      DispatchQueue.main.async {
        bonjour?.finish()
        watcher.destroy()
      }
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

// Keep discovery on the current Wi-Fi link, including when a VPN is active.
private func wifiNetwork() -> (address: UInt32, mask: UInt32, index: UInt32)? {
  var head: UnsafeMutablePointer<ifaddrs>?
  guard getifaddrs(&head) == 0, let first = head else { return nil }
  defer { freeifaddrs(first) }
  for node in sequence(first: first, next: { $0.pointee.ifa_next }) {
    let entry = node.pointee
    guard String(cString: entry.ifa_name) == "en0",
          entry.ifa_flags & UInt32(IFF_UP) != 0,
          let address = entry.ifa_addr, address.pointee.sa_family == AF_INET,
          let mask = entry.ifa_netmask else { continue }
    func ipv4(_ pointer: UnsafeMutablePointer<sockaddr>) -> UInt32 {
      pointer.withMemoryRebound(to: sockaddr_in.self, capacity: 1) {
        UInt32(bigEndian: $0.pointee.sin_addr.s_addr)
      }
    }
    let index = if_nametoindex(entry.ifa_name)
    if index != 0 { return (ipv4(address), ipv4(mask), index) }
  }
  return nil
}

// Only the phone's private IPv4 subnet, capped at its own /24.
private func rendererHosts(_ address: UInt32, _ mask: UInt32) -> [String] {
  guard address >> 24 == 10 || address >> 20 == 0xac1 ||
        address >> 16 == 0xc0a8 || address >> 16 == 0xa9fe else { return [] }
  let network = address & mask
  let broadcast = network | ~mask
  func usable(_ ip: UInt32) -> Bool {
    ip != address && ip > network && ip < broadcast && ip & mask == network
  }
  var hosts = [String]()
  let prefix = address & 0xffffff00
  for last in 1...254 where usable(prefix | UInt32(last)) {
    let host = "\(address >> 24).\((address >> 16) & 255).\((address >> 8) & 255).\(last)"
    hosts.append(host)
  }
  return hosts
}

private func discoverRenderers(
  _ hosts: [String], requests: [String]? = nil, interface: UInt32? = nil,
  cancelled: () -> Bool = { false }
) -> [String] {
  guard !hosts.isEmpty else { return [] }
  let fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
  guard fd >= 0 else { return [] }
  defer { close(fd) }
  if var index = interface {
    guard setsockopt(fd, IPPROTO_IP, IP_BOUND_IF, &index, socklen_t(MemoryLayout<UInt32>.size)) == 0
      else { return [] }
  }
  var address = sockaddr_in()
  address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
  address.sin_family = sa_family_t(AF_INET)
  address.sin_port = UInt16(1900).bigEndian
  let length = socklen_t(address.sin_len)
  var sent = Set<String>()
  for host in hosts {
    if cancelled() { return [] }
    guard inet_pton(AF_INET, host, &address.sin_addr) == 1 else { continue }
    let messages = requests ?? ["device:MediaRenderer:1", "service:AVTransport:1"].map {
      ["M-SEARCH * HTTP/1.1", "HOST: \(host):1900", "MAN: \"ssdp:discover\"", "MX: 1",
       "ST: urn:schemas-upnp-org:\($0)", "", ""].joined(separator: "\r\n")
    }
    withUnsafePointer(to: &address) { pointer in
      pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { target in
        for message in messages {
          let count = message.withCString { sendto(fd, $0, message.utf8.count, 0, target, length) }
          if count > 0 { sent.insert(host) }
        }
      }
    }
    if interface != nil { usleep(8000) }
  }
  guard !sent.isEmpty else { return [] }
  var results = Set<String>()
  var buffer = [UInt8](repeating: 0, count: 8192)
  var descriptor = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
  let deadline = ProcessInfo.processInfo.systemUptime + (interface == nil ? 4.5 : 3)
  while results.count < 32 && !cancelled() {
    let remaining = deadline - ProcessInfo.processInfo.systemUptime
    guard remaining > 0 else { break }
    let ready = poll(&descriptor, 1, min(200, Int32(remaining * 1000)))
    if ready == 0 { continue }
    guard ready > 0, descriptor.revents & Int16(POLLIN) != 0 else { break }
    var sender = sockaddr_in()
    var size = length
    let count = withUnsafeMutablePointer(to: &sender) { pointer in
      pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        recvfrom(fd, &buffer, 8192, 0, $0, &size)
      }
    }
    guard count > 0 else { break }
    let reply = String(decoding: buffer.prefix(count), as: UTF8.self)
    guard let line = reply.components(separatedBy: .newlines).first(where: {
      $0.lowercased().hasPrefix("location:")
    }) else { continue }
    let location = String(line.dropFirst(9)).trimmingCharacters(in: .whitespaces)
    var host = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
    guard inet_ntop(AF_INET, &sender.sin_addr, &host, socklen_t(INET_ADDRSTRLEN)) != nil,
          URL(string: location)?.host == String(cString: host) else { continue }
    if !sent.contains("239.255.255.250") && !sent.contains(String(cString: host)) { continue }
    results.insert(location)
  }
  return Array(results)
}

// Use the system Bonjour browser for the declared audio service types. A
// resolved host is only a candidate until it supplies a renderer description.
private final class BonjourSearch: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
  private var browsers = [NetServiceBrowser]()
  private var services = [NetService]()
  private var results = [[String: Any]]()
  private var completion: (([[String: Any]]) -> Void)?

  func start(_ types: [String], completion: @escaping ([[String: Any]]) -> Void) {
    self.completion = completion
    for type in types {
      let browser = NetServiceBrowser()
      browser.delegate = self
      browsers.append(browser)
      browser.searchForServices(ofType: type + ".", inDomain: "local.")
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in self?.finish() }
  }

  func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
    guard completion != nil, services.count < 64 else { return }
    services.append(service)
    service.delegate = self
    service.resolve(withTimeout: 2)
  }

  func netServiceDidResolveAddress(_ service: NetService) {
    guard completion != nil else { return }
    let type = service.type.trimmingCharacters(in: CharacterSet(charactersIn: "."))
    let path = service.txtRecordData().flatMap { NetService.dictionary(fromTXTRecord: $0)["path"] }
      .flatMap { String(data: $0, encoding: .utf8) } ?? ""
    for data in service.addresses ?? [] {
      var address = sockaddr_in()
      guard data.count >= MemoryLayout<sockaddr_in>.size else { continue }
      _ = withUnsafeMutableBytes(of: &address) { data.copyBytes(to: $0) }
      guard address.sin_family == AF_INET else { continue }
      var host = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      guard inet_ntop(AF_INET, &address.sin_addr, &host, socklen_t(INET_ADDRSTRLEN)) != nil else { continue }
      results.append(["type": type, "host": String(cString: host), "port": service.port, "path": path])
    }
  }

  func finish() {
    guard let done = completion else { return }
    completion = nil
    for browser in browsers {
      browser.delegate = nil
      browser.stop()
    }
    for service in services {
      service.delegate = nil
      service.stop()
    }
    browsers.removeAll()
    services.removeAll()
    done(results)
  }
}
