import { useSyncExternalStore } from "react";
import {
  FIRST_ACCOUNT_ID,
  activeAccountId,
  setActiveScope,
} from "@/lib/account-scope";
import { AppStorage, SecureStorage } from "@/lib/storage";
import type { TailscaleSettings } from "@/lib/types/tailscale";
import { hostOf } from "@/lib/url";

/**
 * The accounts on this phone: each is one user on one server, with a sign-in,
 * custom headers and queue of its own. One is active, and
 * lib/account-scope.ts points storage at it.
 *
 * A `serverId` names a server's downloads and unsent plays. Users who sign in
 * at one account's sign-in screen share it, since that's surely one server:
 * the saves already tell users apart, and their copies of a song stay one
 * file. A server added again gets its own, because two homes or two tailnets
 * can each have a server at the same address.
 */
export type SavedAccount = {
  id: string;
  serverId: string;
  serverUrl: string;
  /** The app's Tailscale node it's reached through, or null when direct. */
  node: string | null;
  /** Null until someone signs in, or when an older version signed out. */
  userId: number | null;
  username: string | null;
  signedIn: boolean;
  /** Its server was added, and nobody has signed in there yet. */
  isNew?: true;
  /** A Discover layout copied from another account waits to go to its server. */
  owesDiscoverLayout?: boolean;
};

type Accounts = {
  accounts: SavedAccount[];
  /** Isn't in `accounts` while a new account has no server yet. */
  activeId: string;
  /** A change to one account's settings goes to the others too. */
  syncsSettings: boolean;
};

let state: Accounts = {
  accounts: [],
  activeId: FIRST_ACCOUNT_ID,
  syncsSettings: false,
};
/**
 * Counts up while any account is left, so a new one never picks up what a
 * removed one left behind.
 */
let nextId = 2;
/** The account Add Account left, which Cancel goes back to. */
let returnId: string | null = null;
let ready: Promise<void> | null = null;
let lastWrite: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function commit(next: Accounts, { persist = true } = {}): void {
  state = next;
  const active = findAccount(next.activeId);
  setActiveScope({
    accountId: next.activeId,
    serverId: active?.serverId ?? next.activeId,
  });
  if (persist) write();
  listeners.forEach((listener) => listener());
}

function write(): void {
  const record = JSON.stringify({
    accounts: state.accounts,
    // A launch can't open an account that has no server yet.
    activeId: activeAccount() ? state.activeId : returnId,
    nextId,
    syncsSettings: state.syncsSettings,
  });
  lastWrite = lastWrite.then(() => AppStorage.setAccounts(record));
}

/** Resolves once storage points at the account that was active last. */
export function accountsReady(): Promise<void> {
  ready ??= read();
  return ready;
}

/** Reads the accounts again, for the auth provider's start. */
export function loadAccounts(): Promise<void> {
  ready = read();
  return ready;
}

async function read(): Promise<void> {
  const stored = parse(await AppStorage.getAccounts());
  // Also when the list can't be read: the first account is still on the phone.
  const accounts = stored?.accounts.length
    ? stored.accounts
    : await accountBeforeList();
  nextId = stored?.nextId ?? 2;
  returnId = null;
  const active =
    accounts.find((account) => account.id === stored?.activeId) ??
    accounts.find((account) => account.signedIn) ??
    accounts[0];
  commit(
    {
      accounts,
      activeId: active?.id ?? FIRST_ACCOUNT_ID,
      syncsSettings: accounts.length > 1 && !!stored?.syncsSettings,
    },
    { persist: false },
  );
}

/** The one account of a version from before the list. */
async function accountBeforeList(): Promise<SavedAccount[]> {
  const id = FIRST_ACCOUNT_ID;
  const [serverUrl, tailscale, token, userJson] = await Promise.all([
    AppStorage.getServerUrl(id),
    AppStorage.getTailscale(id),
    SecureStorage.getToken(id),
    SecureStorage.getUser(id),
  ]);
  if (!serverUrl) return [];
  const account = {
    id,
    serverId: id,
    serverUrl,
    node: nodeOf(tailscale),
    signedIn: !!token,
  };
  try {
    const user = JSON.parse(userJson ?? "null");
    if (typeof user?.id === "number" && typeof user.username === "string") {
      return [{ ...account, userId: user.id, username: user.username }];
    }
  } catch {}
  return [{ ...account, userId: null, username: null }];
}

function nodeOf(tailscale: TailscaleSettings | null): string | null {
  return tailscale ? (tailscale.node ?? FIRST_ACCOUNT_ID) : null;
}

export function getAccounts(): SavedAccount[] {
  return state.accounts;
}

function findAccount(id: string): SavedAccount | undefined {
  return state.accounts.find((account) => account.id === id);
}

/** Null while a new account has no server yet. */
export function activeAccount(): SavedAccount | null {
  return findAccount(activeAccountId()) ?? null;
}

export function otherAccounts(): SavedAccount[] {
  return state.accounts.filter((account) => account.id !== state.activeId);
}

/** Where signing out leads: the next signed-in account down the list. */
export function nextSignedInAccount(): SavedAccount | null {
  const { accounts, activeId } = state;
  const at = accounts.findIndex((account) => account.id === activeId);
  return (
    [...accounts.slice(at + 1), ...accounts.slice(0, Math.max(at, 0))].find(
      (account) => account.signedIn,
    ) ?? null
  );
}

/** Where removing the active account leads, and Cancel while adding one. */
export function accountToReturnTo(): SavedAccount | null {
  const others = otherAccounts();
  return (
    others.find((account) => account.id === returnId) ??
    nextSignedInAccount() ??
    others[0] ??
    null
  );
}

export function activateAccount(id: string): void {
  returnId = null;
  commit({ ...state, activeId: id });
}

/** Makes an account with no server yet active, for Get Started to fill in. */
export function activateNewAccount(): void {
  const { accounts } = state;
  if (activeAccount()) returnId = state.activeId;
  if (accounts.length === 0) nextId = 2;
  const id = accounts.length === 0 ? FIRST_ACCOUNT_ID : takeId();
  commit({ ...state, activeId: id });
}

function takeId(): string {
  const id = String(nextId);
  nextId += 1;
  return id;
}

/** Lists the active account under the server it just connected to. */
export function saveAccountServer(
  serverUrl: string,
  tailscale: TailscaleSettings | null,
): void {
  const { accounts, activeId } = state;
  const account: SavedAccount = {
    id: activeId,
    serverId: activeId,
    serverUrl,
    node: nodeOf(tailscale),
    userId: null,
    username: null,
    signedIn: false,
    isNew: true,
  };
  commit({
    ...state,
    accounts: [...accounts.filter((other) => other.id !== activeId), account],
  });
}

/**
 * The account for a user signing in at the active one's server. Another user's
 * account is never reused: its downloads wait for them.
 */
export function accountForUser(user: {
  id: number;
  username: string;
}): SavedAccount | null {
  const active = activeAccount();
  if (!active || active.userId === user.id) return active;
  const { serverId, serverUrl, node } = active;
  const known = state.accounts.find(
    (account) =>
      account.userId === user.id &&
      (account.serverId === serverId ||
        // The same user at the same address, reached the same way, is taken
        // to be the same account added again.
        (account.username === user.username &&
          account.node === node &&
          account.serverUrl.toLowerCase() === serverUrl.toLowerCase())),
  );
  if (known) return known;
  if (active.userId === null) return active;
  const account: SavedAccount = {
    id: takeId(),
    serverId,
    serverUrl,
    node,
    userId: user.id,
    username: user.username,
    signedIn: false,
    isNew: true,
  };
  commit({ ...state, accounts: [...state.accounts, account] });
  return account;
}

export function markSignedIn(user: { id: number; username: string }): void {
  returnId = null;
  updateAccount(state.activeId, {
    userId: user.id,
    username: user.username,
    signedIn: true,
    isNew: undefined,
  });
}

export function markSignedOut(id: string): void {
  updateAccount(id, { signedIn: false });
}

function updateAccount(id: string, change: Partial<SavedAccount>): void {
  const account = findAccount(id);
  if (!account) return;
  const keys = Object.keys(change) as (keyof SavedAccount)[];
  if (keys.every((key) => account[key] === change[key])) return;
  const updated = { ...account, ...change };
  commit({
    ...state,
    accounts: state.accounts.map((other) =>
      other === account ? updated : other,
    ),
  });
}

/** Takes an account off the list. The caller deletes what it kept. */
export function dropAccount(id: string): void {
  if (!findAccount(id)) return;
  const accounts = state.accounts.filter((account) => account.id !== id);
  commit({
    ...state,
    accounts,
    // With one left there's no switch to see, so the next one added starts
    // out on its own.
    syncsSettings: state.syncsSettings && accounts.length > 1,
  });
}

export function isSyncingSettings(): boolean {
  return state.syncsSettings;
}

export function setSyncsSettings(syncsSettings: boolean): void {
  commit({ ...state, syncsSettings });
}

export function owesDiscoverLayout(id: string): boolean {
  return !!findAccount(id)?.owesDiscoverLayout;
}

export function markOwesDiscoverLayout(id: string, owes: boolean): void {
  if (owesDiscoverLayout(id) !== owes) {
    updateAccount(id, { owesDiscoverLayout: owes });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return function unsubscribe(): void {
    listeners.delete(listener);
  };
}

const getState = () => state;

export function useAccounts(): Accounts {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function accountName(account: SavedAccount): string {
  return account.username ?? "Not Signed In";
}

export function accountSubtitle(account: SavedAccount): string {
  const host = hostOf(account.serverUrl);
  return account.signedIn || account.username === null
    ? host
    : `${host} · Signed Out`;
}

function parse(raw: string | null): {
  accounts: SavedAccount[];
  activeId: unknown;
  nextId: number;
  syncsSettings: boolean;
} | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.accounts)) return null;
    const accounts = (parsed.accounts as unknown[]).filter(isSavedAccount);
    const highest = Math.max(1, ...accounts.map(({ id }) => Number(id) || 1));
    return {
      accounts,
      activeId: parsed.activeId,
      nextId: Math.max(Number(parsed.nextId) || 2, highest + 1),
      syncsSettings: parsed.syncsSettings === true,
    };
  } catch {
    return null;
  }
}

function isSavedAccount(value: unknown): value is SavedAccount {
  if (typeof value !== "object" || value === null) return false;
  const account = value as Record<string, unknown>;
  return (
    typeof account.id === "string" &&
    typeof account.serverId === "string" &&
    typeof account.serverUrl === "string" &&
    (account.node === null || typeof account.node === "string") &&
    (account.userId === null || typeof account.userId === "number") &&
    (account.username === null || typeof account.username === "string") &&
    typeof account.signedIn === "boolean"
  );
}
