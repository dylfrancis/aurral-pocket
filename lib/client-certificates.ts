import { Alert } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";

import { IS_ANDROID } from "@/constants/platform";
import { activeAccountId } from "@/lib/account-scope";
import { getAccounts } from "@/lib/accounts";
import { AppStorage } from "@/lib/storage";
import {
  chooseCertificate,
  importCertificateFile,
  pruneCertificates,
  WrongPasswordError,
  type ClientCertificate,
} from "@/modules/tailscale/client-certificates";

export {
  areClientCertificatesAvailable,
  type ClientCertificate,
} from "@/modules/tailscale/client-certificates";

// iOS maps the MIME type to the .p12 and .pfx file type.
const P12_TYPE = "application/x-pkcs12";

/**
 * Asks for a client certificate for the server: on Android from the ones
 * installed under Settings › Security, on iOS from a .p12 or .pfx file, kept
 * in the keychain once its password opens it. Null when the user picks none.
 */
export async function pickClientCertificate(
  serverUrl: string,
): Promise<ClientCertificate | null> {
  if (IS_ANDROID) return chooseCertificate(serverUrl);

  const picked = await DocumentPicker.getDocumentAsync({
    type: P12_TYPE,
    copyToCacheDirectory: true,
  });
  if (picked.canceled) return null;
  const file = picked.assets[0];
  try {
    let message = `Enter the password for “${file.name}”.`;
    for (;;) {
      const password = await askForPassword(message);
      if (password === null) return null;
      try {
        return await importCertificateFile(file.uri, password);
      } catch (error) {
        if (!(error instanceof WrongPasswordError)) throw error;
        message = `That password doesn’t open “${file.name}”. Try again.`;
      }
    }
  } finally {
    // The copy still holds the key, behind its password.
    try {
      new File(file.uri).delete();
    } catch {}
  }
}

function askForPassword(message: string): Promise<string | null> {
  return new Promise((resolve) =>
    Alert.prompt(
      "Certificate Password",
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
        { text: "Import", onPress: (password) => resolve(password ?? "") },
      ],
      "secure-text",
    ),
  );
}

/**
 * Deletes the certificates the keychain keeps that no account uses any more,
 * as one imported for a connect that was then cancelled.
 */
export async function forgetUnusedCertificates(): Promise<void> {
  const accounts = new Set([
    activeAccountId(),
    ...getAccounts().map((account) => account.id),
  ]);
  const inUse = await Promise.all(
    [...accounts].map((account) => AppStorage.getClientCertificate(account)),
  );
  await pruneCertificates(
    inUse.flatMap((certificate) => (certificate ? [certificate.id] : [])),
  );
}
