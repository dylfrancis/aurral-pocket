import Foundation

/// Carries Siri's questions to JS and JS's answers back. A question asked
/// before JS listens, as on a cold start, waits here until it does; one past
/// its timeout gets no answer, so Siri hears the app is unavailable.
final class SiriRequests {
  static let shared = SiriRequests()

  typealias Answer = [String: Any]

  private let queue = DispatchQueue(label: "com.aurral.siri.requests")
  private var waiting: [String: (Answer?, Bool) -> Void] = [:]
  /// The questions JS has been handed and may still be working on.
  private var handed: Set<String> = []
  private var unsent: [Answer] = []
  private var send: ((Answer) -> Void)?
  /// Whose `send` it is. After a reload the old module stops listening later
  /// than the new one starts, and must not take the new one's sender away.
  private var listener: ObjectIdentifier?
  private var startReactNative: (() -> Void)?

  /// Starts React Native when no window has started it. The intent handler
  /// gets it from the app delegate.
  func setStartReactNative(_ start: @escaping () -> Void) {
    queue.async { self.startReactNative = start }
  }

  /// Ask JS a question. `reply` runs once, on a background queue, with JS's
  /// answer or nil when none came in time, and whether JS was handed the
  /// question at all.
  func ask(_ question: Answer, timeout: TimeInterval, reply: @escaping (Answer?, Bool) -> Void) {
    let id = UUID().uuidString
    var payload = question
    payload["id"] = id

    queue.async {
      self.waiting[id] = reply
      if let send = self.send {
        self.handed.insert(id)
        send(payload)
      } else {
        self.unsent.append(payload)
        let start = self.startReactNative
        DispatchQueue.main.async { start?() }
      }
      self.queue.asyncAfter(deadline: .now() + timeout) {
        self.finish(id, with: nil)
      }
    }
  }

  /// JS's answer to the question with this id. Late answers are dropped.
  func answer(_ id: String, with answer: Answer) {
    queue.async { self.finish(id, with: answer) }
  }

  func listen(for owner: AnyObject, _ send: @escaping (Answer) -> Void) {
    let owner = ObjectIdentifier(owner)
    queue.async {
      self.listener = owner
      self.send = send
      let pending = self.unsent.filter { question in
        guard let id = question["id"] as? String else { return false }
        return self.waiting[id] != nil
      }
      self.unsent = []
      pending.forEach { question in
        if let id = question["id"] as? String { self.handed.insert(id) }
        send(question)
      }
    }
  }

  func stopListening(for owner: AnyObject) {
    let owner = ObjectIdentifier(owner)
    queue.async {
      guard self.listener == owner else { return }
      self.listener = nil
      self.send = nil
    }
  }

  /// Runs on `queue`.
  private func finish(_ id: String, with answer: Answer?) {
    guard let reply = waiting.removeValue(forKey: id) else { return }
    reply(answer, handed.remove(id) != nil)
  }
}
