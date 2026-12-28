import AVFoundation

/// Read the encoded track, before the mixer changes its rate or converts it to float.
struct StreamFormat {
  let codec: String
  let sampleRate: Double
  let bits: Double
  let kbps: Double

  init(_ audio: AudioStreamBasicDescription, estimatedRate: Float) {
    sampleRate = audio.mSampleRate
    switch audio.mFormatID {
    case kAudioFormatAppleLossless: codec = "ALAC"
    case kAudioFormatFLAC: codec = "FLAC"
    case kAudioFormatMPEGLayer3: codec = "MP3"
    case kAudioFormatMPEG4AAC, kAudioFormatMPEG4AAC_HE, kAudioFormatMPEG4AAC_HE_V2,
         kAudioFormatMPEG4AAC_LD, kAudioFormatMPEG4AAC_ELD: codec = "AAC"
    case kAudioFormatOpus: codec = "Opus"
    case kAudioFormatLinearPCM: codec = "PCM"
    default: codec = ""
    }
    // Core Audio often leaves mBitsPerChannel at zero for compressed lossless files.
    if audio.mFormatID == kAudioFormatFLAC || audio.mFormatID == kAudioFormatAppleLossless {
      let depths: [UInt32: UInt32] = [1: 16, 2: 20, 3: 24, 4: 32]
      bits = Double(audio.mBitsPerChannel > 0 ? audio.mBitsPerChannel : depths[audio.mFormatFlags] ?? 0)
    } else {
      bits = audio.mFormatID == kAudioFormatLinearPCM ? Double(audio.mBitsPerChannel) : 0
    }
    let rate = audio.mFormatID == kAudioFormatLinearPCM
      ? audio.mSampleRate * Double(audio.mBytesPerFrame) * 8 : Double(estimatedRate)
    kbps = rate.isFinite && rate > 0 ? (rate / 1000).rounded() : 0
  }

  static func read(_ track: AVAssetTrack) async -> StreamFormat? {
    guard let description = try? await track.load(.formatDescriptions).first,
          let audio = CMAudioFormatDescriptionGetStreamBasicDescription(description)?.pointee
    else { return nil }
    let rate = (try? await track.load(.estimatedDataRate)) ?? 0
    return StreamFormat(audio, estimatedRate: rate)
  }
}

extension TrackPlayerCore {
  func readStreamFormat(_ item: AVPlayerItem) {
    guard !isCasting, player?.currentItem === item, let id = item.trackId,
          let track = item.tracks.first(where: { $0.isEnabled && $0.assetTrack?.mediaType == .audio })?.assetTrack
    else { return }
    Task { [weak self, weak item] in
      guard let format = await StreamFormat.read(track) else { return }
      self?.playerQueue.async { [weak self, weak item] in
        guard let self, let item, self.player?.currentItem === item, !self.isCasting else { return }
        self.streamFormatListeners.forEach {
          $0(id, format.codec, format.kbps, format.sampleRate, format.bits)
        }
      }
    }
  }
}
