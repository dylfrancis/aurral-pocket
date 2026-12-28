import CarPlay
import XCTest
@testable import NitroPlayer

/// CarPlay ends the app when a call fails and has no completion block. Going back with only the root open counts as a
/// failure too, and the app asks for that on every sign-in and sign-out.
final class CarPlayFailedCallTests: XCTestCase {
  private let manager = CarPlayManager.shared
  private var car: FakeCar!

  override func setUpWithError() throws {
    try super.setUpWithError()
    car = FakeCar.make()
    manager.connect(car)
    try manager.setRoot(json: #"{"templates":[\#(template("root"))]}"#)
    settle()
    FakeCar.calls = []
  }

  override func tearDown() {
    manager.disconnect(car)
    car = nil
    UserDefaults.standard.removeObject(forKey: "NitroPlayerCarPlayRoot")
    super.tearDown()
  }

  func testGoingBackWithOnlyTheRootOpenAsksCarPlayForNothing() {
    manager.popToRoot()
    manager.pop()
    settle()

    XCTAssertEqual(FakeCar.calls, [])
    XCTAssertEqual(FakeCar.stack.count, 1)
  }

  func testGoingBackToTheRootClosesTheScreensOverIt() throws {
    try manager.push(json: template("album"))
    try manager.push(json: template("artist"))
    settle()
    XCTAssertEqual(FakeCar.stack.count, 3)

    manager.popToRoot()
    settle()

    XCTAssertEqual(FakeCar.stack.count, 1)
  }

  func testGoingBackClosesTheTopScreen() throws {
    try manager.push(json: template("album"))
    try manager.push(json: template("artist"))
    settle()

    manager.pop()
    settle()

    XCTAssertEqual(FakeCar.stack.count, 2)
  }

  func testARefusedCallNeverEndsTheApp() throws {
    try manager.push(json: template("album"))
    manager.showNowPlaying()
    try manager.push(json: template("artist"))
    settle()
    FakeCar.calls = []
    FakeCar.refusesCalls = true

    manager.pop()
    manager.popToRoot()
    manager.showNowPlaying()
    try manager.update(json: template("artist"))
    try manager.update(json: template("root"))
    settle()

    XCTAssertEqual(FakeCar.calls, ["pop", "popToRoot", "popTo", "pop", "push", "setRoot"])
  }

  private func template(_ id: String) -> String {
    #"{"type":"grid","id":"\#(id)","title":"\#(id)","buttons":[{"id":"row","title":"Row","image":"star"}]}"#
  }

  /// The manager hops to the main queue for every call
  private func settle() {
    let settled = expectation(description: "the main queue is empty")
    DispatchQueue.main.async { settled.fulfill() }
    wait(for: [settled], timeout: 5)
  }
}

/// The car's side of CarPlay: a stack of screens that turns down what CarPlay turns down. Its state is static
/// because CarPlay doesn't let an app make a controller, so no Swift initializer runs to set up stored properties.
private final class FakeCar: CPInterfaceController {
  static var stack: [CPTemplate] = []
  static var calls: [String] = []
  static var refusesCalls = false
  /// CarPlay's is nil until a root is set, which Swift can't return here
  private static let noRoot = CPGridTemplate(title: nil, gridButtons: [])

  static func make() -> FakeCar {
    stack = []
    calls = []
    refusesCalls = false
    return (FakeCar.self as NSObject.Type).init() as! FakeCar
  }

  override var templates: [CPTemplate] { Self.stack }
  override var topTemplate: CPTemplate? { Self.stack.last }
  override var rootTemplate: CPTemplate { Self.stack.first ?? Self.noRoot }
  override var carTraitCollection: UITraitCollection { UITraitCollection(displayScale: 2) }

  override func setRootTemplate(
    _ rootTemplate: CPTemplate, animated: Bool, completion: ((Bool, Error?) -> Void)? = nil
  ) {
    answer("setRoot", completion) {
      Self.stack = [rootTemplate]
      return true
    }
  }

  override func pushTemplate(
    _ templateToPush: CPTemplate, animated: Bool, completion: ((Bool, Error?) -> Void)? = nil
  ) {
    answer("push", completion) {
      Self.stack.append(templateToPush)
      return true
    }
  }

  override func popTemplate(animated: Bool, completion: ((Bool, Error?) -> Void)? = nil) {
    answer("pop", completion) { self.close(downTo: Self.stack.count - 1) }
  }

  override func popToRootTemplate(animated: Bool, completion: ((Bool, Error?) -> Void)? = nil) {
    answer("popToRoot", completion) { self.close(downTo: 1) }
  }

  override func pop(
    to targetTemplate: CPTemplate, animated: Bool, completion: ((Bool, Error?) -> Void)? = nil
  ) {
    answer("popTo", completion) {
      guard let index = Self.stack.firstIndex(where: { $0 === targetTemplate }) else { return false }
      return self.close(downTo: index + 1)
    }
  }

  /// CarPlay reports success only if it closed at least one screen
  private func close(downTo count: Int) -> Bool {
    guard count >= 1, count < Self.stack.count else { return false }
    Self.stack.removeLast(Self.stack.count - count)
    return true
  }

  private func answer(_ call: String, _ completion: ((Bool, Error?) -> Void)?, _ change: () -> Bool) {
    Self.calls.append(call)
    let succeeded = !Self.refusesCalls && change()
    if !succeeded, completion == nil { XCTFail("CarPlay ends the app: \(call) failed with no completion block") }
    completion?(succeeded, succeeded ? nil : NSError(domain: CarPlayErrorDomain, code: 1))
  }
}
