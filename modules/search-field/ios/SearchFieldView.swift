import ExpoModulesCore
import UIKit

/// UIKit's own search bar, for a search field inside a page rather than the
/// navigation bar. It sets its own height; the page sets its width.
final class SearchFieldView: ExpoView, UISearchBarDelegate {
  private let searchBar = UISearchBar()
  private var reportedHeight: CGFloat = 0

  /// Cancel shows while the field is in use. A sheet with its own Cancel turns it off.
  var showsCancelButton = true

  let onChangeText = EventDispatcher()
  let onSearchButtonPress = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    searchBar.searchBarStyle = .minimal
    searchBar.autocapitalizationType = .none
    searchBar.autocorrectionType = .no
    searchBar.delegate = self
    searchBar.frame = bounds
    searchBar.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(searchBar)
  }

  var placeholder: String? {
    get { searchBar.placeholder }
    set { searchBar.placeholder = newValue }
  }

  var textColor: UIColor? {
    get { searchBar.searchTextField.textColor }
    set { searchBar.searchTextField.textColor = newValue }
  }

  /// The cursor and the Cancel button.
  var accentColor: UIColor? {
    get { searchBar.tintColor }
    set { searchBar.tintColor = newValue }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0 else { return }
    let height = searchBar.sizeThatFits(
      CGSize(width: bounds.width, height: .greatestFiniteMagnitude)
    ).height
    guard height > 0, height != reportedHeight else { return }
    reportedHeight = height
    // A negative width leaves the width to the page's layout.
    setViewSize(CGSize(width: -1, height: height))
  }

  func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
    onChangeText(["text": searchText])
  }

  func searchBarTextDidBeginEditing(_ searchBar: UISearchBar) {
    if showsCancelButton {
      searchBar.setShowsCancelButton(true, animated: true)
    }
  }

  func searchBarTextDidEndEditing(_ searchBar: UISearchBar) {
    searchBar.setShowsCancelButton(false, animated: true)
  }

  func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {
    searchBar.resignFirstResponder()
    onSearchButtonPress(["text": searchBar.text ?? ""])
  }

  /// As in a navigation bar's search, Cancel clears the field and closes the
  /// keyboard.
  func searchBarCancelButtonClicked(_ searchBar: UISearchBar) {
    let hadText = !(searchBar.text ?? "").isEmpty
    searchBar.text = ""
    searchBar.resignFirstResponder()
    if hadText {
      onChangeText(["text": ""])
    }
  }
}
