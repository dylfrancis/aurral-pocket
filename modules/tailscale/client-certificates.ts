import { requireOptionalNativeModule } from "expo-modules-core";

/** A client certificate the gateway shows a server that asks for one (mTLS). */
export type ClientCertificate = {
  /** The keychain item's id on iOS, the system store's alias on Android. */
  id: string;
  /** The certificate's subject, to show. */
  name: string;
  /** When it stops being valid, in milliseconds since 1970. */
  expiresAt: number;
};

type ClientCertificatesNativeModule = {
  /** False in a build without the gateway library. */
  isAvailable: boolean;
  /** iOS only. */
  importFile?(uri: string, password: string): Promise<string>;
  /** Android only. */
  choose?(serverUrl: string): Promise<string | null>;
  prune(keep: string[]): Promise<void>;
};

/** Null on web and in Expo Go. */
const ClientCertificates =
  requireOptionalNativeModule<ClientCertificatesNativeModule>(
    "ClientCertificates",
  );

export const areClientCertificatesAvailable =
  ClientCertificates?.isAvailable === true;

/** The password doesn't open the file. */
export class WrongPasswordError extends Error {
  constructor() {
    super("The password is wrong.");
    this.name = "WrongPasswordError";
  }
}

function required(): ClientCertificatesNativeModule {
  if (!ClientCertificates || !areClientCertificatesAvailable) {
    throw new Error("Client certificates aren't available on this device.");
  }
  return ClientCertificates;
}

/**
 * Expo puts the native module's own reason after the function's name, as
 * "Calling the 'importFile' function has failed → Caused by: …", which isn't
 * for people to read.
 */
function withNativeReason(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const reason = error.message.split("→ Caused by:").pop()?.trim();
  if (!reason || reason === error.message) return error;
  return Object.assign(new Error(reason), {
    code: (error as { code?: unknown }).code,
  });
}

function parse(json: string): ClientCertificate {
  const { id, name, expiresAt } = JSON.parse(json) as ClientCertificate;
  return { id, name, expiresAt };
}

/**
 * iOS: keeps a .p12 or .pfx file in the keychain, with its password. Throws
 * WrongPasswordError for a password that doesn't open it.
 */
export async function importCertificateFile(
  uri: string,
  password: string,
): Promise<ClientCertificate> {
  const module = required();
  if (!module.importFile) throw new Error("Import a certificate on iOS only.");
  try {
    return parse(await module.importFile(uri, password));
  } catch (error) {
    if ((error as { code?: unknown }).code === "ERR_WRONG_PASSWORD") {
      throw new WrongPasswordError();
    }
    throw withNativeReason(error);
  }
}

/**
 * Android: the system's "Choose certificate" dialog, for one installed under
 * Settings › Security. Null when the user picks none.
 */
export async function chooseCertificate(
  serverUrl: string,
): Promise<ClientCertificate | null> {
  const module = required();
  if (!module.choose) throw new Error("Choose a certificate on Android only.");
  const json = await module.choose(serverUrl).catch((error: unknown) => {
    throw withNativeReason(error);
  });
  return json ? parse(json) : null;
}

/** Deletes every certificate the app keeps itself but these. */
export function pruneCertificates(keep: string[]): Promise<void> {
  return areClientCertificatesAvailable && ClientCertificates
    ? ClientCertificates.prune(keep)
    : Promise.resolve();
}
