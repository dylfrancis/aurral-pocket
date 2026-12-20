import ExpoModulesCore

public final class SearchFieldModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SearchField")

    View(SearchFieldView.self) {
      Events("onChangeText", "onSearchButtonPress")

      Prop("placeholder") { (view: SearchFieldView, placeholder: String?) in
        view.placeholder = placeholder
      }

      Prop("textColor") { (view: SearchFieldView, color: UIColor?) in
        view.textColor = color
      }

      Prop("accentColor") { (view: SearchFieldView, color: UIColor?) in
        view.accentColor = color
      }

      Prop("showsCancelButton") { (view: SearchFieldView, shows: Bool?) in
        view.showsCancelButton = shows ?? true
      }
    }
  }
}
