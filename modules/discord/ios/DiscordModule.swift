import ExpoModulesCore
import UIKit

struct DiscordSong: Record {
  @Field var title: String = ""
  @Field var artist: String?
  @Field var album: String?
  @Field var coverUrl: String?
  @Field var buttonUrl: String?
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
}

private final class DiscordException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

public final class DiscordModule: Module {
  private let bridge = DiscordBridge()

  public func definition() -> ModuleDefinition {
    Name("Discord")

    Constant("isAvailable") { DiscordBridge.isAvailable }

    Constant("needsSignIn") { true }

    Events("onStatus")

    OnCreate { [weak self] in
      self?.bridge.onStatus = { [weak self] status, error in
        self?.sendEvent("onStatus", ["status": status, "error": error as Any])
      }
    }

    OnDestroy {
      let bridge = self.bridge
      DispatchQueue.main.async { bridge.disconnect() }
    }

    AsyncFunction("authorize") { (appId: String, promise: Promise) in
      self.bridge.authorize(UInt64(appId) ?? 0, completion: Self.settleTokens(promise))
    }.runOnQueue(.main)

    AsyncFunction("refresh") { (appId: String, refreshToken: String, promise: Promise) in
      self.bridge.refresh(
        UInt64(appId) ?? 0, token: refreshToken, completion: Self.settleTokens(promise))
    }.runOnQueue(.main)

    AsyncFunction("revoke") { (appId: String, token: String, promise: Promise) in
      self.bridge.revoke(UInt64(appId) ?? 0, token: token, completion: Self.settle(promise))
    }.runOnQueue(.main)

    AsyncFunction("connect") { (accessToken: String, promise: Promise) in
      self.bridge.connect(accessToken, completion: Self.settle(promise))
    }.runOnQueue(.main)

    AsyncFunction("disconnect") {
      self.bridge.disconnect()
    }.runOnQueue(.main)

    // The id is Android's. The connection here already knows it.
    AsyncFunction("show") { (_: String, song: DiscordSong, promise: Promise) in
      self.bridge.showTitle(
        song.title,
        artist: song.artist,
        album: song.album,
        coverUrl: song.coverUrl,
        buttonUrl: song.buttonUrl,
        startMs: UInt64(max(0, song.startMs)),
        endMs: UInt64(max(0, song.endMs)),
        completion: Self.settle(promise))
    }.runOnQueue(.main)

    AsyncFunction("clear") {
      Self.stayAwakeBriefly()
      self.bridge.clear()
    }.runOnQueue(.main)
  }

  /// iOS can suspend the app as soon as the music stops, before Discord hears
  /// about it.
  private static func stayAwakeBriefly() {
    let app = UIApplication.shared
    var task = UIBackgroundTaskIdentifier.invalid
    let end = {
      guard task != .invalid else { return }
      app.endBackgroundTask(task)
      task = .invalid
    }
    task = app.beginBackgroundTask(withName: "discord-clear", expirationHandler: end)
    DispatchQueue.main.asyncAfter(deadline: .now() + 10, execute: end)
  }

  private static func settle(_ promise: Promise) -> (String?) -> Void {
    return { error in
      if let error {
        promise.reject(DiscordException(error))
      } else {
        promise.resolve(nil)
      }
    }
  }

  private static func settleTokens(_ promise: Promise) -> ([String: Any]?, String?) -> Void {
    return { tokens, error in
      if let tokens {
        promise.resolve(tokens)
      } else {
        promise.reject(DiscordException(error ?? "Discord gave no tokens"))
      }
    }
  }
}
