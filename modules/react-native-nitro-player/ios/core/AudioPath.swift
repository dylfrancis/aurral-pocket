import AVFoundation

extension TrackPlayerCore {
  /// Only read the active session. Requesting a preferred rate or attaching a
  /// processing tap here could change the very path the user is inspecting.
  func audioPathSnapshot() -> AudioPathSnapshot? {
    guard !isCasting, let player, let item = player.currentItem,
          let id = item.trackId, item.status == .readyToPlay else { return nil }
    let session = AVAudioSession.sharedInstance()
    let ports = session.currentRoute.outputs
    let eq = EqualizerCore.shared
    let tap = item.audioMix != nil && eq.isEnabled()
    let boost = tap ? Double(LevelBoost.shared.gains.playing) : 1
    return AudioPathSnapshot(
      entryId: id,
      sampleRate: ports.isEmpty ? 0 : session.sampleRate,
      bitsPerSample: 0, // AVAudioSession does not expose the DAC word length.
      channels: ports.isEmpty ? 0 : Double(session.outputNumberOfChannels),
      playerVolume: player.isMuted ? 0 : Double(player.volume),
      boostDb: 20 * log10(boost),
      speed: Double(player.rate),
      equalized: tap && eq.withGainsLock { eq.currentGains.contains { $0 != 0 } },
      systemVolume: Double(session.outputVolume),
      transport: ports.map { Self.transport($0.portType) }.joined(separator: " + "),
      device: ports.map(\.portName).joined(separator: " + ")
    )
  }

  private static func transport(_ port: AVAudioSession.Port) -> String {
    switch port {
    case .bluetoothA2DP: return "Bluetooth A2DP"
    case .bluetoothHFP: return "Bluetooth HFP"
    case .bluetoothLE: return "Bluetooth LE"
    case .airPlay: return "AirPlay"
    case .usbAudio: return "USB"
    case .headphones, .lineOut: return "Wired"
    case .builtInSpeaker, .builtInReceiver: return "Built-in"
    case .HDMI: return "HDMI"
    case .carAudio: return "Car audio"
    default: return port.rawValue
    }
  }
}
