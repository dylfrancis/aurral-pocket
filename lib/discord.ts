import { useSyncExternalStore } from "react";
import { getServerUrl } from "@/lib/api/client";
import { getAlbumCover } from "@/lib/api/library";
import { coverArtUrlFrom } from "@/lib/cover-art";
import { createTrackShareLink } from "@/lib/api/share-links";
import { createListeners } from "@/lib/listeners";
import { getPlaybackSettings } from "@/lib/player/playback-settings";
import {
  isPlaybackActive,
  onPlaybackStateChange,
  onProgress,
  type PlaybackProgress,
} from "@/lib/player/player";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";
import { onSettingsSyncStarted } from "@/lib/settings-sync";
import { SecureStorage, SHARED_DISCORD_SLOT } from "@/lib/storage";
import { fullSizeCoverUrl, originOf } from "@/lib/url";
import {
  addDiscordStatusListener,
  authorizeDiscord,
  clearDiscord,
  connectDiscord,
  disconnectDiscord,
  discordNeedsSignIn,
  isDiscordAppInstalled,
  isDiscordAvailable,
  refreshDiscord,
  revokeDiscord,
  showOnDiscord,
  type DiscordTokens,
} from "@/modules/discord";

/**
 * Shows the playing song on the listener's Discord profile. Each account links
 * its own Discord, or, with Sync Settings on, every account shares one. Discord
 * replaces the sign-in at each refresh, so a shared one is a slot of its own
 * rather than a copy per account.
 *
 * On iOS a link is a Discord sign-in, and Aurral connects itself. Android
 * hands the song to the Discord app on the phone, with no sign-in, so a link
 * there only records that the account turned it on.
 */

type SignIn = Pick<DiscordTokens, "accessToken" | "refreshToken"> & {
  expiresAt: number;
};

type Link = SignIn | { throughApp: true };

function isSignIn(value: Link | null): value is SignIn {
  return !!value && "accessToken" in value;
}

type Shown = {
  entryId: string;
  startMs: number;
  endMs: number;
  coverUrl?: string;
  buttonUrl?: string;
};

export type DiscordState = {
  linked: boolean;
  error: string | null;
  song: string | null;
};

const REFRESH_WITHIN_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 30_000;
/** Discord drops updates that come faster than about five in 20 seconds. */
const MIN_GAP_MS = 4_000;
/** Within the 10 seconds `clearDiscord` keeps the app awake. */
const DISCONNECT_AFTER_MS = 8_000;
/** How far playback can drift from the timer Discord shows before it's sent again. */
const DRIFT_MS = 2_000;
const LOOKUP_RETRY_MS = 5 * 60 * 1000;
const LOOKUPS_KEPT = 100;
const MAX_TEXT = 128;
/** The close code for a token Discord doesn't accept. */
const REJECTED_TOKEN = "4004";

const LINK_FAILED = "Couldn’t connect Discord. Try again.";
const LINK_REVOKED =
  "Discord no longer lets Aurral show your music. Connect it again.";
const UNREACHABLE = discordNeedsSignIn
  ? "Couldn’t reach Discord. Aurral tries again while music plays."
  : "Couldn’t reach the Discord app. Check that you’re signed in to it.";
const NO_DISCORD_APP =
  "Install the Discord app and sign in, then connect it here.";

/** Whose link shows: an account's id, or the shared slot. */
let slot: string | null = null;
let link: Link | null = null;
/**
 * Counts up whenever the link in hand stops counting, so a refresh that ends
 * after a disconnect or a switch doesn't bring it back.
 */
let generation = 0;
/** Reads and writes of the stored links, one at a time. */
let linkWork: Promise<unknown> = Promise.resolve();

let connection = discordNeedsSignIn ? "Disconnected" : "Ready";
let opening = false;
let nextOpenAt = 0;
let shown: Shown | null = null;
let nextShowAt = 0;
let wanted = false;
let leaveTimer: ReturnType<typeof setTimeout> | null = null;

let state: DiscordState = { linked: false, error: null, song: null };
const listeners = createListeners();

function setState(change: Partial<DiscordState>): void {
  state = { ...state, ...change };
  listeners.emit();
}

/** Discord's own error text is for developers, so it only goes to the console. */
function fail(message: string, cause: unknown): void {
  if (__DEV__) console.log("[discord]", cause);
  setState({ error: message });
}

function says(error: unknown, code: string): boolean {
  return error instanceof Error && error.message.includes(code);
}

/** The listener closed Discord's permission screen. */
function isDeclined(error: unknown): boolean {
  return says(error, "access_denied");
}

/** Removed from Discord's Authorized Apps, or replaced by a later sign-in. */
function isRevoked(error: unknown): boolean {
  return says(error, "invalid_grant");
}

function cancelLeaving(): void {
  if (leaveTimer) clearTimeout(leaveTimer);
  leaveTimer = null;
}

/** The link in hand stops counting: unlinked, forgotten or switched away. */
function dropLinkInHand(): void {
  generation += 1;
  link = null;
  setState({ linked: false });
}

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = linkWork.then(work, work);
  linkWork = next.catch(() => {});
  return next;
}

function parseLink(raw: string | null): Link | null {
  try {
    const value = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    if (!discordNeedsSignIn)
      return value?.throughApp === true ? (value as Link) : null;
    return typeof value?.accessToken === "string" &&
      typeof value.refreshToken === "string" &&
      typeof value.expiresAt === "number"
      ? (value as SignIn)
      : null;
  } catch {
    return null;
  }
}

async function readLink(from: string): Promise<Link | null> {
  return parseLink(await SecureStorage.getDiscordLink(from));
}

/** Revokes it on Discord too. */
async function forgetStoredLink(from: string): Promise<void> {
  const old = await readLink(from);
  await SecureStorage.deleteDiscordLink(from);
  if (isSignIn(old)) await revokeDiscord(old.refreshToken).catch(() => {});
}

async function keep(
  fresh: DiscordTokens | null,
  into: string,
  from = generation,
): Promise<void> {
  const kept: Link = fresh
    ? {
        accessToken: fresh.accessToken,
        refreshToken: fresh.refreshToken,
        expiresAt: Date.now() + fresh.expiresIn * 1000,
      }
    : { throughApp: true };
  await SecureStorage.setDiscordLink(into, JSON.stringify(kept));
  if (slot !== into || generation !== from) return;
  link = kept;
  setState({ linked: true });
}

/** Turning Sync Settings on shares the account's link, as it does its other settings. */
function shareLink(from: string): Promise<void> {
  return inTurn(async () => {
    const own = await SecureStorage.getDiscordLink(from);
    await forgetStoredLink(SHARED_DISCORD_SLOT);
    if (!own) return;
    await SecureStorage.setDiscordLink(SHARED_DISCORD_SLOT, own);
    await SecureStorage.deleteDiscordLink(from);
  });
}

if (isDiscordAvailable) onSettingsSyncStarted((from) => void shareLink(from));

/**
 * With Sync Settings off, a shared link belongs to the account that's open.
 * Sync goes off when it's turned off, and when all but one account goes.
 */
async function claimSharedLink(accountId: string): Promise<void> {
  const shared = await SecureStorage.getDiscordLink(SHARED_DISCORD_SLOT);
  if (!shared) return;
  await forgetStoredLink(accountId);
  await SecureStorage.setDiscordLink(accountId, shared);
  await SecureStorage.deleteDiscordLink(SHARED_DISCORD_SLOT);
}

async function open(): Promise<void> {
  if (!isSignIn(link) || !slot || opening) return;
  if (connection !== "Disconnected") return;
  if (Date.now() < nextOpenAt) return;
  const from = slot;
  const asOf = generation;
  const isCurrent = () => slot === from && generation === asOf;
  opening = true;
  nextOpenAt = Date.now() + RETRY_AFTER_MS;
  try {
    if (link.expiresAt - Date.now() < REFRESH_WITHIN_MS) {
      const old = link.refreshToken;
      await inTurn(async () => keep(await refreshDiscord(old), from, asOf));
    }
    if (!isCurrent() || !isSignIn(link)) return;
    await connectDiscord(link.accessToken);
  } catch (error) {
    if (!isCurrent()) return;
    if (!isRevoked(error)) {
      fail(UNREACHABLE, error);
      return;
    }
    dropLinkInHand();
    fail(LINK_REVOKED, error);
    await inTurn(() => SecureStorage.deleteDiscordLink(from));
  } finally {
    opening = false;
  }
}

/**
 * Discord rejects text shorter than two characters. Cut by character, so an
 * emoji at the limit isn't split in half.
 */
function asText(value: string | null | undefined): string | undefined {
  const text = value && Array.from(value.trim()).slice(0, MAX_TEXT).join("");
  if (!text) return undefined;
  return text.length === 1 ? `${text}​` : text;
}

type Lookup = { url?: string; retryAt: number };

/**
 * Answers right away with what's known, and starts finding the rest. The
 * next progress report picks up what was found.
 */
function lookUp(
  found: Map<string, Lookup>,
  key: string,
  find: () => Promise<string | null>,
): string | undefined {
  const known = found.get(key);
  if (known && (known.url || Date.now() < known.retryAt)) return known.url;
  if (found.size >= LOOKUPS_KEPT) {
    found.delete(found.keys().next().value as string);
  }
  const entry: Lookup = { retryAt: Date.now() + LOOKUP_RETRY_MS };
  found.set(key, entry);
  void find().then(
    (url) => {
      if (url) entry.url = url;
    },
    () => {},
  );
  return undefined;
}

const covers = new Map<string, Lookup>();
const trackLinks = new Map<string, Lookup>();

async function isReachable(url: string): Promise<boolean> {
  const response = await fetch(url, { method: "HEAD" });
  return response.ok;
}

/**
 * The album's cover as Aurral finds it. Discord fetches the image itself, so a
 * cover Aurral serves from its own address can't be shown. An archive cover
 * has no smaller sizes for a few days after an upload, so the original stands
 * in for a missing one.
 */
function coverFor(track: PlayerTrack): string | undefined {
  const mbid = track.albumMbid;
  if (!mbid) return undefined;
  return lookUp(covers, mbid, async () => {
    const url = coverArtUrlFrom(
      await getAlbumCover(mbid, {
        artistName: track.artist,
        albumTitle: track.album || undefined,
      }),
    );
    if (!url || originOf(url) === originOf(getServerUrl())) return null;
    if (await isReachable(url)) return url;
    const original = fullSizeCoverUrl(url);
    return original !== url && (await isReachable(original)) ? original : null;
  });
}

function buttonFor(track: PlayerTrack): string | undefined {
  const artistName = track.artist?.trim();
  if (!getPlaybackSettings().discordTrackLinks || !artistName) return undefined;
  const title = track.title.trim();
  const albumTitle = track.album?.trim() || undefined;
  const key = JSON.stringify([slot, title, artistName, albumTitle]);
  return lookUp(trackLinks, key, () =>
    createTrackShareLink({ title, artistName, albumTitle }),
  );
}

/** A cover or button that turns up changes what's shown at the next report. */
function hear({ track, position, duration }: PlaybackProgress): void {
  const title = asText(track.title);
  // A seek while paused reports progress too.
  if (!link || !title || !isPlaybackActive()) return;
  wanted = true;
  cancelLeaving();
  if (connection !== "Ready") {
    void open();
    return;
  }

  const now = Date.now();
  const startMs = Math.round(now - position * 1000);
  const next: Shown = {
    entryId: queueEntryId(track),
    startMs,
    endMs: duration > 0 ? Math.round(startMs + duration * 1000) : 0,
    coverUrl: coverFor(track),
    buttonUrl: buttonFor(track),
  };
  const isShown =
    shown?.entryId === next.entryId &&
    shown.coverUrl === next.coverUrl &&
    shown.buttonUrl === next.buttonUrl &&
    Math.abs(shown.startMs - next.startMs) < DRIFT_MS &&
    Math.abs(shown.endMs - next.endMs) < DRIFT_MS;
  if (isShown || now < nextShowAt) return;

  shown = next;
  nextShowAt = now + MIN_GAP_MS;
  showOnDiscord({
    title,
    artist: asText(track.artist),
    album: asText(track.album),
    coverUrl: next.coverUrl,
    buttonUrl: next.buttonUrl,
    startMs: next.startMs,
    endMs: next.endMs,
  }).then(
    () => {
      if (shown === next) setState({ song: track.title, error: null });
    },
    (error: unknown) => {
      // A newer update has gone out since.
      if (shown !== next) return;
      shown = null;
      nextShowAt = Date.now() + RETRY_AFTER_MS;
      fail(UNREACHABLE, error);
    },
  );
}

/** Stays connected for a short pause, then leaves. */
function clearSong(): void {
  if (!wanted) return;
  wanted = false;
  shown = null;
  setState({ song: null });
  void clearDiscord().catch(() => {});
  cancelLeaving();
  leaveTimer = setTimeout(() => {
    leaveTimer = null;
    nextOpenAt = 0;
    void disconnectDiscord().catch(() => {});
  }, DISCONNECT_AFTER_MS);
}

/** Android has no connection of Aurral's own to wait for. */
const RESTING = discordNeedsSignIn ? "Disconnected" : "Ready";

function leave(): void {
  cancelLeaving();
  wanted = false;
  shown = null;
  connection = RESTING;
  setState({ song: null });
  void disconnectDiscord().catch(() => {});
}

/**
 * Shows what plays on the open account's Discord, or the shared one with Sync
 * Settings on. Returns stop.
 */
export function startDiscordPresence({
  accountId,
  syncs,
}: {
  accountId: string;
  syncs: boolean;
}): () => void {
  if (!isDiscordAvailable) return () => {};
  const from = syncs ? SHARED_DISCORD_SLOT : accountId;
  slot = from;
  dropLinkInHand();
  const asOf = generation;
  nextOpenAt = 0;
  setState({ error: null, song: null });
  void inTurn(async () => {
    if (!syncs) await claimSharedLink(accountId);
    const stored = await readLink(from);
    if (slot !== from || generation !== asOf) return;
    link = stored;
    setState({ linked: !!stored });
  }).catch((error: unknown) => fail(LINK_FAILED, error));

  const statusListener = addDiscordStatusListener(({ status, error }) => {
    connection = status;
    // A new connection starts with nothing shown.
    shown = null;
    if (status === "Ready") {
      setState({ error: null });
      return;
    }
    setState({ song: null });
    if (isSignIn(link) && error?.includes(REJECTED_TOKEN)) link.expiresAt = 0;
    if (error && wanted) fail(UNREACHABLE, error);
  });
  const stopProgress = onProgress(hear);
  const stopState = onPlaybackStateChange((playback) => {
    if (playback === "paused" || playback === "stopped") clearSong();
  });
  return () => {
    stopProgress();
    stopState();
    statusListener?.remove();
    if (slot === from) slot = null;
    dropLinkInHand();
    leave();
  };
}

export async function linkDiscord(): Promise<void> {
  const into = slot;
  if (!into) return;
  setState({ error: null });
  try {
    if (!discordNeedsSignIn && !(await isDiscordAppInstalled())) {
      setState({ error: NO_DISCORD_APP });
      return;
    }
    const fresh = discordNeedsSignIn ? await authorizeDiscord() : null;
    const asOf = generation;
    await inTurn(async () => {
      await forgetStoredLink(into);
      await keep(fresh, into, asOf);
    });
    nextOpenAt = 0;
  } catch (error) {
    if (!isDeclined(error)) fail(LINK_FAILED, error);
  }
}

export async function unlinkDiscord(): Promise<void> {
  const from = slot;
  if (!from) return;
  dropLinkInHand();
  setState({ error: null });
  void clearDiscord().catch(() => {});
  leave();
  await inTurn(() => forgetStoredLink(from));
}

/**
 * For signing out or removing an account: forgets its own link, and the
 * shared one with `shared`, here and on Discord.
 */
export function forgetDiscordLink(
  accountId: string,
  { shared = false }: { shared?: boolean } = {},
): Promise<void> {
  if (!isDiscordAvailable) return Promise.resolve();
  const slots = shared ? [accountId, SHARED_DISCORD_SLOT] : [accountId];
  if (slot && slots.includes(slot)) {
    dropLinkInHand();
    leave();
  }
  return inTurn(async () => {
    for (const each of slots) await forgetStoredLink(each);
  });
}

function subscribe(listener: () => void): () => void {
  return listeners.add(listener);
}

export function useDiscord(): DiscordState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
