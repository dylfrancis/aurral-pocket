import AVFoundation
import ExpoModulesCore
import ShazamKit

/// The audio session belongs to the player, so everything here runs on the
/// main queue and hands the session back as it found it.
public final class ShazamModule: Module {
  /// A new one for each listen: an engine keeps the input format it first saw,
  /// which is stale once the route has changed.
  private var audioEngine: AVAudioEngine?
  private var session: SHSession?
  private var matchDelegate: MatchDelegate?
  private var isListening = false
  private var endObservers: [NSObjectProtocol] = []
  /// The session's category before listening began. Left on `.record`, the
  /// app can't play audio, and the player sets its category only at launch.
  private var categoryBeforeListening:
    (category: AVAudioSession.Category, mode: AVAudioSession.Mode,
     options: AVAudioSession.CategoryOptions)?

  public func definition() -> ModuleDefinition {
    Name("Shazam")

    Events("onMatch", "onNoMatch", "onError", "onLevel")

    AsyncFunction("startListening") { (_: String?, promise: Promise) in
      // The developer token is iOS-irrelevant: catalog access rides the app's
      // ShazamKit entitlement. The argument exists only to share a JS signature
      // with Android, where the token is mandatory.
      self.startListening(promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("stopListening") {
      self.stopListening()
    }.runOnQueue(.main)

    OnDestroy {
      DispatchQueue.main.async { self.stopListening() }
    }
  }

  private func startListening(promise: Promise) {
    if isListening {
      promise.resolve(nil)
      return
    }

    requestMicrophonePermission { [weak self] granted in
      guard let self else {
        promise.resolve(nil)
        return
      }
      guard granted else {
        self.sendEvent(
          "onError",
          ["code": "permission", "message": "Microphone permission denied"]
        )
        promise.reject("permission", "Microphone permission denied")
        return
      }
      // A second start can have got in behind the permission prompt.
      if self.isListening {
        promise.resolve(nil)
        return
      }

      do {
        try self.beginSession()
        self.isListening = true
        promise.resolve(nil)
      } catch {
        self.endSession()
        self.sendEvent(
          "onError",
          ["code": "unavailable", "message": error.localizedDescription]
        )
        promise.reject("unavailable", error.localizedDescription)
      }
    }
  }

  /// A throw leaves the session half made. The caller ends it.
  private func beginSession() throws {
    let audioSession = AVAudioSession.sharedInstance()
    categoryBeforeListening = (
      audioSession.category, audioSession.mode, audioSession.categoryOptions
    )
    try audioSession.setCategory(.record, mode: .default)
    try audioSession.setActive(true)

    let engine = AVAudioEngine()
    audioEngine = engine

    let session = SHSession()
    // An answer from a listen that has ended says nothing about this one.
    let delegate = MatchDelegate(
      onMatch: { [weak self, weak session] match in
        guard let self, let session, self.session === session else { return }
        self.emitMatch(match)
      },
      onNoMatch: { [weak self, weak session] in
        guard let self, let session, self.session === session else { return }
        self.sendEvent("onNoMatch")
      },
      onError: { [weak self, weak session] error in
        guard let self, let session, self.session === session else { return }
        self.sendEvent(
          "onError",
          ["code": "error", "message": error?.localizedDescription ?? "Match failed"]
        )
      }
    )
    session.delegate = delegate
    self.session = session
    self.matchDelegate = delegate

    try startEngine(engine, feeding: session)
    observeEnd(of: engine)
  }

  private func startEngine(_ engine: AVAudioEngine, feeding session: SHSession) throws {
    let inputNode = engine.inputNode
    let format = inputNode.outputFormat(forBus: 0)
    // With no usable input, as during a call or in the Simulator with no
    // microphone, the format is empty, and a tap with it raises an
    // Objective-C exception that Swift can't catch.
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw MicrophoneUnavailable()
    }
    // The tap runs on the audio thread, so it holds the session itself
    // instead of reading this module's.
    inputNode.installTap(onBus: 0, bufferSize: 2048, format: format) {
      [weak self, session] buffer, time in
      session.matchStreamingBuffer(buffer, at: time)
      self?.emitLevel(from: buffer)
    }
    engine.prepare()
    try engine.start()
  }

  /// A new input, such as headphones that connect as listening starts, stops
  /// the engine and changes its format. Listening carries on with the new one.
  private func followInputChange() {
    guard isListening, let engine = audioEngine, let session else { return }
    engine.inputNode.removeTap(onBus: 0)
    do {
      try startEngine(engine, feeding: session)
    } catch {
      fail("The audio input changed")
    }
  }

  /// A call or Siri stops the engine without a word, and the sheet would go on
  /// showing that it listens.
  private func observeEnd(of engine: AVAudioEngine) {
    let center = NotificationCenter.default
    endObservers = [
      center.addObserver(
        forName: AVAudioSession.interruptionNotification,
        object: AVAudioSession.sharedInstance(),
        queue: .main
      ) { [weak self] notification in
        let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        guard type == AVAudioSession.InterruptionType.began.rawValue else { return }
        self?.fail("Listening was interrupted")
      },
      center.addObserver(
        forName: .AVAudioEngineConfigurationChange,
        object: engine,
        queue: .main
      ) { [weak self] _ in
        self?.followInputChange()
      },
    ]
  }

  private func fail(_ message: String) {
    guard isListening else { return }
    stopListening()
    sendEvent("onError", ["code": "error", "message": message])
  }

  /// RMS of the buffer mapped from ~-50 dBFS…0 dBFS onto 0…1 for the UI.
  private func emitLevel(from buffer: AVAudioPCMBuffer) {
    guard let channel = buffer.floatChannelData?[0] else { return }
    let frames = Int(buffer.frameLength)
    guard frames > 0 else { return }

    var sumSquares: Float = 0
    for i in 0..<frames {
      let sample = channel[i]
      sumSquares += sample * sample
    }
    let rms = sqrt(sumSquares / Float(frames))
    let db = 20 * log10(max(rms, 1e-7))
    let level = max(0, min(1, (db + 50) / 50))
    sendEvent("onLevel", ["level": Double(level)])
  }

  private func stopListening() {
    guard isListening else { return }
    isListening = false
    endSession()
  }

  /// Also ends a session that failed part way through starting. The audio
  /// session stays active: the player activates it only once, so one made
  /// inactive here is never made active again.
  private func endSession() {
    endObservers.forEach { NotificationCenter.default.removeObserver($0) }
    endObservers = []
    if let engine = audioEngine {
      engine.inputNode.removeTap(onBus: 0)
      engine.stop()
    }
    audioEngine = nil
    session = nil
    matchDelegate = nil
    restoreAudioCategory()
  }

  private func restoreAudioCategory() {
    guard let previous = categoryBeforeListening else { return }
    categoryBeforeListening = nil
    try? AVAudioSession.sharedInstance().setCategory(
      previous.category,
      mode: previous.mode,
      options: previous.options
    )
  }

  private func emitMatch(_ match: SHMatch) {
    guard let item = match.mediaItems.first else {
      sendEvent("onNoMatch")
      return
    }
    sendEvent(
      "onMatch",
      [
        "match": [
          "title": item.title ?? "",
          "artist": item.artist as Any,
          "album": NSNull(),
          "artworkUrl": item.artworkURL?.absoluteString as Any,
          "appleMusicUrl": item.appleMusicURL?.absoluteString as Any,
          "isrc": item.isrc as Any,
          "shazamId": item.shazamID as Any,
        ],
      ]
    )
    // A streaming session keeps firing as long as audio flows; one confident
    // match is enough, so tear down immediately.
    stopListening()
  }

  private func requestMicrophonePermission(_ completion: @escaping (Bool) -> Void) {
    if #available(iOS 17.0, *) {
      AVAudioApplication.requestRecordPermission { granted in
        DispatchQueue.main.async { completion(granted) }
      }
    } else {
      AVAudioSession.sharedInstance().requestRecordPermission { granted in
        DispatchQueue.main.async { completion(granted) }
      }
    }
  }
}

private struct MicrophoneUnavailable: LocalizedError {
  var errorDescription: String? { "The microphone isn't available right now." }
}

private final class MatchDelegate: NSObject, SHSessionDelegate {
  private let onMatch: (SHMatch) -> Void
  private let onNoMatch: () -> Void
  private let onError: (Error?) -> Void

  init(
    onMatch: @escaping (SHMatch) -> Void,
    onNoMatch: @escaping () -> Void,
    onError: @escaping (Error?) -> Void
  ) {
    self.onMatch = onMatch
    self.onNoMatch = onNoMatch
    self.onError = onError
  }

  func session(_ session: SHSession, didFind match: SHMatch) {
    DispatchQueue.main.async { self.onMatch(match) }
  }

  func session(
    _ session: SHSession,
    didNotFindMatchFor signature: SHSignature,
    error: Error?
  ) {
    DispatchQueue.main.async {
      if let error {
        self.onError(error)
      } else {
        self.onNoMatch()
      }
    }
  }
}
