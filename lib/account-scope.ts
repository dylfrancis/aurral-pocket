/**
 * Which account the phone's storage is read and written for. `lib/accounts.ts`
 * sets it; storage only needs to know the names.
 *
 * The first account keeps the names from before Pocket had more than one, so
 * an update finds its sign-in and downloads where they were.
 */
export const FIRST_ACCOUNT_ID = "1";

let accountId = FIRST_ACCOUNT_ID;
let serverId = FIRST_ACCOUNT_ID;

export function activeAccountId(): string {
  return accountId;
}

/** Names the downloads and unsent plays, which several accounts can share. */
export function activeServerId(): string {
  return serverId;
}

export function setActiveScope(next: {
  accountId: string;
  serverId: string;
}): void {
  accountId = next.accountId;
  serverId = next.serverId;
}

/**
 * The key of something one user chose on the phone, such as a page's layout.
 * User ids repeat from one server to the next.
 */
export function userKey(
  prefix: string,
  userId: number | null,
  server = serverId,
): string {
  return scopedName(userId ? `${prefix}:${userId}` : prefix, server);
}

/** A storage key or folder name for one account or server. */
export function scopedName(name: string, id: string): string {
  return id === FIRST_ACCOUNT_ID ? name : `${name}.${id}`;
}
