import ExpoModulesCore
import UIKit

/// Keeps the app running for the short time iOS allows once its music stops,
/// and says when that time is nearly up, or the time JS asked for is up.
public final class BackgroundTimeModule: Module {
  private struct Hold {
    let task: UIBackgroundTaskIdentifier
    let timer: Timer
    let until: Date
  }

  /// Seconds left when JS hears the time is ending: enough to close a socket.
  private static let endingAt: TimeInterval = 8

  /// Main queue only.
  private var holds: [String: Hold] = [:]

  public func definition() -> ModuleDefinition {
    Name("BackgroundTime")

    Events("onEnding")

    AsyncFunction("hold") { (id: String, ms: Double) in
      self.hold(id, until: Date(timeIntervalSinceNow: ms / 1000))
    }.runOnQueue(.main)

    AsyncFunction("release") { (id: String) in
      self.release(id)
    }.runOnQueue(.main)
  }

  private func hold(_ id: String, until: Date) {
    // JS numbers its holds afresh when it reloads.
    release(id)
    let app = UIApplication.shared
    var task = UIBackgroundTaskIdentifier.invalid
    task = app.beginBackgroundTask(withName: "Aurral \(id)") { [weak self] in
      // iOS ends an app that holds on past its time, so this can't wait for
      // JS, nor for this module to still be around.
      if let self, let hold = self.holds.removeValue(forKey: id) {
        hold.timer.invalidate()
        self.sendEvent("onEnding", ["id": id])
      }
      app.endBackgroundTask(task)
    }
    guard task != .invalid else {
      sendEvent("onEnding", ["id": id])
      return
    }
    // iOS's time left is unlimited while the app is open or plays, and counts
    // down once iOS may suspend it.
    let timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] timer in
      guard let self, self.holds[id] != nil else {
        timer.invalidate()
        return
      }
      self.checkTime(id, timer)
    }
    holds[id] = Hold(task: task, timer: timer, until: until)
    checkTime(id, timer)
  }

  private func checkTime(_ id: String, _ timer: Timer) {
    guard let hold = holds[id], timer.isValid,
      UIApplication.shared.backgroundTimeRemaining < Self.endingAt || Date() >= hold.until
    else {
      return
    }
    timer.invalidate()
    sendEvent("onEnding", ["id": id])
  }

  private func release(_ id: String) {
    guard let hold = holds.removeValue(forKey: id) else { return }
    hold.timer.invalidate()
    UIApplication.shared.endBackgroundTask(hold.task)
  }
}
