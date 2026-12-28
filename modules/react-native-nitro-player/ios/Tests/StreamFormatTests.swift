import AVFoundation
import XCTest
@testable import NitroPlayer

final class StreamFormatTests: XCTestCase {
  func testCompressedLosslessSourceDepthAndSampleRate() {
    for codec in [kAudioFormatFLAC, kAudioFormatAppleLossless] {
      var audio = AudioStreamBasicDescription()
      audio.mFormatID = codec
      audio.mSampleRate = 96000
      audio.mFormatFlags = 3
      let format = StreamFormat(audio, estimatedRate: 1_024_000)
      XCTAssertEqual(format.bits, 24)
      XCTAssertEqual(format.sampleRate, 96000)
      XCTAssertEqual(format.kbps, 1024)
    }
  }

  func testLossyFlagsAreNotBitDepth() {
    var audio = AudioStreamBasicDescription()
    audio.mFormatID = kAudioFormatMPEG4AAC
    audio.mFormatFlags = 2
    let format = StreamFormat(audio, estimatedRate: .nan)
    XCTAssertEqual(format.codec, "AAC")
    XCTAssertEqual(format.bits, 0)
    XCTAssertEqual(format.kbps, 0)
  }
}
