import ExpoModulesCore
import UIKit

/// Fades the whole screen, native bars and controls included, from how it
/// looked to how it looks once JS has redrawn it.
public final class ScreenFadeModule: Module {
  private static let duration: TimeInterval = 0.3

  /// A picture JS never reveals, as after a reload, fades by itself.
  private static let longestCover: TimeInterval = 1

  /// Main queue only, as the rest is.
  private var picture: UIView?
  private var isFading = false

  public func definition() -> ModuleDefinition {
    Name("ScreenFade")

    AsyncFunction("cover") { () -> Bool in
      self.cover()
    }.runOnQueue(.main)

    AsyncFunction("reveal") {
      self.reveal()
    }.runOnQueue(.main)
  }

  private func cover() -> Bool {
    guard
      UIApplication.shared.applicationState == .active,
      !UIAccessibility.isReduceMotionEnabled,
      let window = Self.keyWindow(),
      let picture = Self.picture(of: window)
    else {
      return false
    }
    picture.isUserInteractionEnabled = false
    picture.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    window.addSubview(picture)
    self.picture?.removeFromSuperview()
    self.picture = picture
    isFading = false
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.longestCover) {
      [weak self, weak picture] in
      if let self, let picture, self.picture === picture { self.reveal() }
    }
    return true
  }

  private func reveal() {
    guard let picture, !isFading else { return }
    isFading = true
    UIView.animate(
      withDuration: Self.duration, delay: 0, options: [.curveEaseOut, .allowUserInteraction]
    ) {
      picture.alpha = 0
    } completion: { _ in
      picture.removeFromSuperview()
      if self.picture === picture { self.picture = nil }
    }
  }

  /// The screen as it is, so a fade that's still running goes on from where it
  /// got to. A window's own picture leaves out the blur of Liquid Glass, and
  /// the bars would turn clear. A window that shares an iPad's screen has to
  /// make do with it.
  private static func picture(of window: UIWindow) -> UIView? {
    window.bounds.size == window.screen.bounds.size
      ? window.screen.snapshotView(afterScreenUpdates: false)
      : window.snapshotView(afterScreenUpdates: false)
  }

  private static func keyWindow() -> UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow)
  }
}
