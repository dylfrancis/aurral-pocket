// Plays a stream in an AVQueuePlayer, set up like the engine's, and prints what the player does
// through a scenario. With serve.py's request log beside it, this shows whether AVPlayer asks for
// a stream again on its own, and where a seek lands.
//
//   afconvert -f adts -d aac -b 192000 tone.wav tone.aac
//   python3 serve.py 18731 tone.aac fast &
//   swiftc -O play.swift -o play && ./play http://127.0.0.1:18731/a.aac pause
//
// Scenarios: pause (pause at 10 s, resume at 50 s), seekback (back, forward, then to 0),
// tail (a seek past the loaded range's estimate, near the end).
//
// AVFoundation's behavior here isn't documented, so rerun this after an iOS or macOS update.

import AVFoundation
import Foundation
let url = URL(string: CommandLine.arguments[1])!
let scenario = CommandLine.arguments[2]
let item = AVPlayerItem(asset: AVURLAsset(url: url))
item.canUseNetworkResourcesForLiveStreamingWhilePaused = true
let player = AVQueuePlayer(items: [item])
player.automaticallyWaitsToMinimizeStalling = true
player.volume = 0
let startedAt = Date()
func log(_ s: String) {
  let ranges = item.loadedTimeRanges.map { r -> String in let x = r.timeRangeValue; return String(format: "%.0f-%.0f", x.start.seconds, CMTimeRangeGetEnd(x).seconds) }.joined(separator: ",")
  print(String(format: "[%6.1fs] %@ | t=%.1f dur=%.1f status=%d tcs=%d loaded=[%@] seekable=%d", Date().timeIntervalSince(startedAt), s, item.currentTime().seconds, item.duration.seconds, item.status.rawValue, player.timeControlStatus.rawValue, ranges, item.seekableTimeRanges.count))
  fflush(stdout)
}
NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: nil) { _ in log("DID PLAY TO END") }
NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: nil, queue: nil) { n in log("FAILED TO END \(n.userInfo ?? [:])") }
NotificationCenter.default.addObserver(forName: .AVPlayerItemPlaybackStalled, object: nil, queue: nil) { _ in log("STALLED") }
NotificationCenter.default.addObserver(forName: AVPlayerItem.timeJumpedNotification, object: nil, queue: nil) { _ in log("time jumped") }
func at(_ s: Double, _ f: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + s, execute: f) }
player.play()
for s in stride(from: 2.0, through: 80, by: 6) { at(s) { log("tick") } }
switch scenario {
case "pause":
  at(10) { log("PAUSE"); player.pause() }
  at(50) { log("RESUME"); player.play() }
case "seekback":
  at(20) { log("SEEK to 2"); player.seek(to: CMTime(seconds: 2, preferredTimescale: 1000), toleranceBefore: .zero, toleranceAfter: .zero) { ok in log("seek finished=\(ok)") } }
  at(40) { log("SEEK to 120"); player.seek(to: CMTime(seconds: 120, preferredTimescale: 1000), toleranceBefore: .zero, toleranceAfter: .zero) { ok in log("seek finished=\(ok)") } }
  at(55) { log("SEEK to 0"); player.seek(to: .zero) { ok in log("seek finished=\(ok)") } }
case "tail":
  at(12) { log("SEEK to 195"); player.seek(to: CMTime(seconds: 195, preferredTimescale: 1000), toleranceBefore: .zero, toleranceAfter: .zero) { ok in log("seek finished=\(ok)") } }
  for s in [13.0, 14, 16, 18, 20, 22] { at(s) { log("t") } }
  at(24) { exit(0) }
default: break
}
at(82) { exit(0) }
RunLoop.main.run()
