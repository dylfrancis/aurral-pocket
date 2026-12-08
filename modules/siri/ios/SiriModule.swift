import ExpoModulesCore
import Intents

public final class SiriModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Siri")

    Events("onRequest")

    OnStartObserving {
      SiriRequests.shared.listen(for: self) { [weak self] question in
        self?.sendEvent("onRequest", question)
      }
    }

    OnStopObserving {
      SiriRequests.shared.stopListening(for: self)
    }

    OnDestroy {
      SiriRequests.shared.stopListening(for: self)
    }

    Function("answer") { (id: String, answer: [String: Any]) in
      SiriRequests.shared.answer(id, with: answer)
    }

    /// Names Siri can't know from its own catalog, so it hears them right.
    Function("setPlaylistNames") { (names: [String]) in
      INVocabulary.shared().setVocabularyStrings(NSOrderedSet(array: names), of: .mediaPlaylistTitle)
    }

    /// Tells Siri this account has a music library worth sending requests to.
    Function("setLibrarySize") { (songCount: Int) in
      let context = INMediaUserContext()
      context.subscriptionStatus = .unknown
      context.numberOfLibraryItems = songCount
      context.becomeCurrent()
    }

    Function("forgetAccount") {
      INVocabulary.shared().removeAllVocabularyStrings()
      INInteraction.deleteAll(completion: nil)
    }
  }
}
