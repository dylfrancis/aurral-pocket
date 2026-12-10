import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeAccountId, scopedName } from "@/lib/account-scope";
import { createListeners } from "@/lib/listeners";

/**
 * A value each account keeps on the phone, read once and shared by every
 * reader. Saves go out in order, so an older one never lands after a newer.
 */
export type AccountStore<T> = {
  /** Settles once the account's value is read. Never rejects. */
  load(account: string): Promise<void>;
  /**
   * Replaces `account`'s value with `change` of it, once read, unless that
   * account is removed first. A value that stores the same as `empty`
   * deletes the stored copy.
   */
  update(account: string, change: (current: T) => T): Promise<void>;
  /** Drops the account's value from memory; lib/storage.ts deletes it on disk. */
  forget(account: string): void;
  get(account: string): T | undefined;
  subscribe(listener: () => void): () => void;
};

/**
 * `name` is the stored name before it's scoped to the account. `parse` turns
 * what's stored into the value, or `empty` when it isn't one.
 */
export function createAccountStore<T>(
  name: string,
  empty: T,
  parse: (stored: unknown) => T,
): AccountStore<T> {
  // By account id. A removed account's id goes to the next one added, so
  // removing an account forgets its entry here as well as on disk.
  const loaded = new Map<string, T>();
  const reads = new Map<string, Promise<void>>();
  // Writes go out in order, so an older value never lands after a newer one.
  const writes = new Map<string, Promise<void>>();
  const listeners = createListeners();
  const emptyJson = JSON.stringify(empty);

  /** What's stored, or `empty` when it can't be read. */
  async function readStored(account: string): Promise<T> {
    try {
      const raw = await AsyncStorage.getItem(scopedName(name, account));
      return parse(raw ? JSON.parse(raw) : null);
    } catch {
      return empty;
    }
  }

  function load(account: string): Promise<void> {
    const pending = reads.get(account);
    if (pending) return pending;
    const read = readStored(account).then((value) => {
      // The account was removed while this ran.
      if (reads.get(account) !== read) return;
      loaded.set(account, value);
      listeners.emit();
    });
    reads.set(account, read);
    return read;
  }

  function save(account: string, value: T): Promise<void> {
    loaded.set(account, value);
    listeners.emit();
    const key = scopedName(name, account);
    const write = (writes.get(account) ?? Promise.resolve()).then(() => {
      // A newer value writes itself, and a removed account keeps nothing.
      if (loaded.get(account) !== value) return;
      const json = JSON.stringify(value);
      return json === emptyJson
        ? AsyncStorage.removeItem(key)
        : AsyncStorage.setItem(key, json);
    });
    const settled = write.catch(() => {});
    writes.set(account, settled);
    return settled;
  }

  return {
    load,
    async update(account, change) {
      await load(account);
      const current = loaded.get(account);
      if (current === undefined) return;
      await save(account, change(current));
    },
    forget(account) {
      loaded.delete(account);
      reads.delete(account);
      listeners.emit();
    },
    get: (account) => loaded.get(account),
    subscribe: listeners.add,
  };
}

/**
 * The active account's value, or undefined until its first read finishes.
 * Call it before anything that suspends, so the read starts on the first
 * render rather than once the page has loaded.
 */
export function useAccountStore<T>(store: AccountStore<T>): T | undefined {
  const account = activeAccountId();
  // Only fills a cache, so it can start during render.
  void store.load(account);
  return useSyncExternalStore(store.subscribe, () => store.get(account));
}
