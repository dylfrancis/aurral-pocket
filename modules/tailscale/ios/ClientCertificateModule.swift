import ExpoModulesCore
import Foundation
import Security
#if canImport(Gateway)
import Gateway
#endif

final class WrongPasswordException: Exception {
  override var reason: String { "The password is wrong." }
}

final class CertificateFileException: GenericException<String> {
  override var reason: String { param }
}

/// Client certificates for servers that ask for one (mTLS). iOS gives apps no
/// certificates installed through Settings, so each is a .p12 file the user
/// imports, kept in the keychain with its password. The gateway reads it each
/// time it starts, and shows it to the server.
public final class ClientCertificateModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ClientCertificates")

    Constant("isAvailable") { TailscaleModule.isAvailable }

    /// Reads a .p12 or .pfx file, keeps it, and describes its certificate as
    /// JSON: id, name and expiresAt.
    AsyncFunction("importFile") { (url: URL, password: String) -> String in
      try ClientCertificateStore.importFile(url, password: password)
    }

    /// Deletes every kept certificate but these.
    AsyncFunction("prune") { (keep: [String]) in
      ClientCertificateStore.prune(keeping: Set(keep))
    }
  }
}

enum ClientCertificateStore {
  private static let service = "com.aurral.client-certificate"

  private struct Stored: Codable {
    let file: Data
    let password: String
  }

  #if canImport(Gateway)
  static func importFile(_ url: URL, password: String) throws -> String {
    let file = try Data(contentsOf: url)
    var error: NSError?
    guard let identity = GatewayReadPKCS12(file, password, &error) else {
      if error?.localizedDescription == GatewayWrongPassword {
        throw WrongPasswordException()
      }
      throw CertificateFileException(readable(error))
    }
    var chainError: NSError?
    let chain = identity.chain(&chainError)
    if let chainError {
      throw CertificateFileException(readable(chainError))
    }
    let described = try describe(chain)
    guard
      let object = try JSONSerialization.jsonObject(with: Data(described.utf8)) as? [String: Any],
      let fingerprint = object["fingerprint"] as? String
    else {
      throw CertificateFileException("The certificate couldn't be read.")
    }
    try save(Stored(file: file, password: password), id: fingerprint)
    var result = object
    result["id"] = fingerprint
    let json = try JSONSerialization.data(withJSONObject: result)
    return String(decoding: json, as: UTF8.self)
  }

  /// The kept certificate for the gateway, or one that tells it the
  /// certificate is gone, so requests fail as that rather than as a refusal.
  static func identity(id: String) -> GatewayIdentityProtocol {
    guard let stored = load(id: id) else {
      return MissingIdentity(reason: "The certificate is no longer on this iPhone.")
    }
    var error: NSError?
    guard let identity = GatewayReadPKCS12(stored.file, stored.password, &error) else {
      return MissingIdentity(reason: readable(error))
    }
    return identity
  }

  private static func describe(_ chain: String) throws -> String {
    var error: NSError?
    let described = GatewayDescribe(chain, &error)
    if let error {
      throw CertificateFileException(readable(error))
    }
    return described
  }
  #else
  static func importFile(_ url: URL, password: String) throws -> String {
    throw CertificateFileException("Client certificates aren't built into this copy of Aurral Pocket.")
  }
  #endif

  static func prune(keeping keep: Set<String>) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecMatchLimit as String: kSecMatchLimitAll,
      kSecReturnAttributes as String: true,
    ]
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
          let items = result as? [[String: Any]]
    else { return }
    for item in items {
      guard let id = item[kSecAttrAccount as String] as? String, !keep.contains(id) else { continue }
      delete(id: id)
    }
  }

  /// Readable after the first unlock, so a locked phone that starts playing
  /// from CarPlay or Siri can still reach the server, and never backed up.
  private static func save(_ stored: Stored, id: String) throws {
    delete(id: id)
    let attributes: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: id,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      kSecValueData as String: try PropertyListEncoder().encode(stored),
    ]
    let status = SecItemAdd(attributes as CFDictionary, nil)
    guard status == errSecSuccess else {
      throw CertificateFileException("The certificate couldn't be saved to the keychain (\(status)).")
    }
  }

  private static func load(id: String) -> Stored? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: id,
      kSecReturnData as String: true,
    ]
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
          let data = result as? Data
    else { return nil }
    return try? PropertyListDecoder().decode(Stored.self, from: data)
  }

  private static func delete(id: String) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: id,
    ]
    SecItemDelete(query as CFDictionary)
  }

  /// The gateway's error without its "gateway: " prefix, which says nothing to
  /// the person reading it.
  private static func readable(_ error: NSError?) -> String {
    let text = error?.localizedDescription ?? "The certificate couldn't be read."
    let trimmed = text.hasPrefix("gateway: ") ? String(text.dropFirst("gateway: ".count)) : text
    let sentence = trimmed.prefix(1).uppercased() + trimmed.dropFirst()
    return sentence.hasSuffix(".") ? sentence : sentence + "."
  }
}

#if canImport(Gateway)
/// Stands in for a kept certificate that's gone: every handshake fails with
/// the reason.
private final class MissingIdentity: NSObject, GatewayIdentityProtocol {
  private let reason: String

  init(reason: String) {
    self.reason = reason
  }

  // gomobile hands back a string that can't be nil, so Swift sees an error
  // pointer here rather than a throw.
  func chain(_ error: NSErrorPointer) -> String {
    error?.pointee = missing
    return ""
  }

  func sign(_ digest: Data?, operation: String?) throws -> Data {
    throw missing
  }

  private var missing: NSError {
    NSError(domain: "ClientCertificates", code: 1, userInfo: [NSLocalizedDescriptionKey: reason])
  }
}
#endif
