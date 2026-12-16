import { activeAccountId } from "@/lib/account-scope";
import { createAccountStore, useAccountStore } from "@/lib/account-store";

/**
 * The server's address on the home network, which Cast devices play from
 * instead of the account's address when it answers. Each account's own,
 * deleted with it. Empty when none is set.
 */
export const CAST_LOCAL_ADDRESS_KEY = "cast_local_address";

const store = createAccountStore<string>(CAST_LOCAL_ADDRESS_KEY, "", (value) =>
  typeof value === "string" ? (normalizeLocalAddress(value) ?? "") : "",
);

/**
 * The address as the app keeps it, with no trailing slash, or null when it
 * isn't a plain http(s) address. A query, a fragment or a user name would be
 * dropped or misread once Pocket adds its own path to it.
 */
export function normalizeLocalAddress(text: string): string | null {
  const trimmed = text.trim().replace(/\/+$/, "");
  const match = /^(https?):\/\/([^/?#@\s]+)(\/[^?#\s]*)?$/i.exec(trimmed);
  if (!match) return null;
  const [, scheme, host, path = ""] = match;
  return `${scheme.toLowerCase()}://${host.toLowerCase()}${path}`;
}

/** The active account's address, or "" while none is set or it's still read. */
export function useCastLocalAddress(): string {
  return useAccountStore(store) ?? "";
}

/** The account's address, once read; "" when none is set. */
export async function castLocalAddress(
  account = activeAccountId(),
): Promise<string> {
  await store.load(account);
  return store.get(account) ?? "";
}

/** Saves an address `normalizeLocalAddress` gave, or "" to remove it. */
export function setCastLocalAddress(
  address: string,
  account = activeAccountId(),
): Promise<void> {
  return store.update(account, () => address);
}

/** Drops the account's address from memory; lib/storage.ts deletes it on disk. */
export function forgetCastLocalAddress(account: string): void {
  store.forget(account);
}
