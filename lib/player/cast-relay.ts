import { customHeadersFor, getServerUrl } from "@/lib/api/client";
import { castCanReachServer, onAurralConnect } from "@/lib/player/cast";
import {
  atLocalBase,
  findCastLocalBase,
  type CastLocalBase,
} from "@/lib/player/cast-local";
import {
  type CastQuality,
  getPlaybackSettings,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import { originOf } from "@/lib/url";
import {
  connectedCastDevice,
  type ConnectedCastDevice,
} from "@/modules/cast-devices";
import {
  canRelayToCast,
  castRelayUrls,
  startCastRelay,
  stopCastRelay,
} from "@/modules/tailscale";

/*
 * Where a Cast device fetches songs from. Usually the server itself, at its
 * address at home when it has one that answers (see cast-local.ts). On
 * Android the phone can also relay: it passes songs and covers on to a Cast
 * device that can't reach the server, or one the listener chose. It serves
 * only the URLs registered here, each under a random key, so the server's
 * token stays on the phone. Songs bigger than MP3 320 go as MP3 320 when the
 * listener's Cast Quality asks, by default only through aurral.dev.
 */

export { canRelayToCast };

const RELAY_PORT = 47863;

/** The device can take a moment to show as the session's after it starts. */
const DEVICE_TRIES = 5;
const DEVICE_RETRY_MS = 500;

/** Cast devices can play from this server, themselves or through the phone. */
export function castAvailable(): boolean {
  return castCanReachServer() || canRelayToCast;
}

export function castNeedsRelay(): boolean {
  return !castCanReachServer();
}

export function relaysToCastDevice(id: string): boolean {
  return getPlaybackSettings().castRelayDevices.includes(id);
}

export function setRelayToCastDevice(id: string, on: boolean): void {
  const others = getPlaybackSettings().castRelayDevices.filter(
    (other) => other !== id,
  );
  setPlaybackSettings({ castRelayDevices: on ? [...others, id] : others });
}

/**
 * Goes up as each Cast session starts and ends, so an answer for one never
 * reaches the next.
 */
let sessionCount = 0;
let casting = false;
let sessionDevice: ConnectedCastDevice | null = null;
/**
 * False with no relay to choose, else resolves whether new URLs go through it.
 */
let usesRelay: Promise<boolean> | false = false;
/** The server the running relay passes on, null while it's closed. */
let relayOrigin: string | null = null;
/**
 * Null with no session, else resolves the server's address at home the
 * session's songs use, or null for the server's own.
 */
let localBase: Promise<CastLocalBase | null> | null = null;

// The relay's native calls run one at a time, so a stop never lands before
// the start it follows.
let relayCalls: Promise<unknown> = Promise.resolve();

function serially<T>(task: () => Promise<T>): Promise<T> {
  const result = relayCalls.then(task, task);
  relayCalls = result.catch(() => {});
  return result;
}

export function castRouteDevice(): string | null {
  return sessionDevice?.id ?? null;
}

/** A Cast session started. The relay opens if its device takes one. */
export function openCastRoute(): void {
  sessionCount += 1;
  casting = true;
  sessionDevice = null;
  usesRelay = canRelayToCast ? chooseRoute(sessionCount) : false;
  localBase = findCastLocalBase();
}

export function closeCastRoute(): void {
  sessionCount += 1;
  casting = false;
  sessionDevice = null;
  usesRelay = false;
  relayOrigin = null;
  localBase = null;
  if (canRelayToCast) void serially(stopCastRelay).catch(() => {});
}

/**
 * After the relay choice changed for the session's device. One turned off
 * stays open for the song playing.
 */
export function rerouteCast(): void {
  if (casting && canRelayToCast) usesRelay = chooseRoute(sessionCount);
}

/**
 * Whether the session's new URLs go through the relay. False if it can't open.
 */
function chooseRoute(session: number): Promise<boolean> {
  return openRelayFor(session).catch(() => false);
}

async function openRelayFor(session: number): Promise<boolean> {
  for (let tries = 1; !sessionDevice && tries <= DEVICE_TRIES; tries += 1) {
    const found = await connectedCastDevice().catch(() => null);
    if (session !== sessionCount) return false;
    sessionDevice = found;
    if (!sessionDevice && tries < DEVICE_TRIES) await delay(DEVICE_RETRY_MS);
  }
  if (
    !sessionDevice ||
    !(castNeedsRelay() || relaysToCastDevice(sessionDevice.id))
  ) {
    return false;
  }
  const server = getServerUrl();
  const origin = originOf(server);
  const peer = sessionDevice.address;
  await serially(() =>
    startCastRelay({
      peer,
      origin,
      headers: customHeadersFor(server),
      port: RELAY_PORT,
    }),
  );
  if (session !== sessionCount) return false;
  relayOrigin = origin;
  return true;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type CastEntry = {
  id: string;
  /** Its Cast URL, with the type after a `#`. */
  url: string;
  /** As MP3 320, when the original is bigger. */
  smaller?: string;
  artwork: string | null;
};

type CastUrls = Record<string, string>;

/**
 * Through the relay when the session uses it, else from the server's address
 * at home or its own, all of which can answer later. Null when there's
 * nothing to send: the session ended, or the relay the server needs didn't
 * open, which the engine asks for again.
 */
export function routeCastUrls(
  entries: CastEntry[],
): CastUrls | Promise<CastUrls | null> {
  const quality = getPlaybackSettings().castQuality;
  // The phone's own address, which the relay also fetches from.
  const fromServer = sized(entries, smallerFrom(getServerUrl(), quality));
  const direct = Object.fromEntries(fromServer.map(({ id, url }) => [id, url]));
  const relayChoice = usesRelay;
  const localChoice = localBase;
  if (relayChoice === false && localChoice === null) return direct;
  const session = sessionCount;
  const fallback = () =>
    session === sessionCount && !castNeedsRelay() ? direct : null;
  return (async () => {
    let relaying = relayChoice !== false && (await relayChoice);
    // Once more for a server that needs it, each time the engine asks.
    const retry = relayChoice !== false && !relaying && castNeedsRelay();
    const moved = relaying && originOf(getServerUrl()) !== relayOrigin;
    if (session === sessionCount && (retry || moved)) {
      usesRelay = chooseRoute(session);
      relaying = await usesRelay;
    }
    if (relaying) {
      const urls = await throughRelay(fromServer);
      return session === sessionCount ? urls : null;
    }
    const local = await localChoice;
    if (!local || session !== sessionCount) return fallback();
    return Object.fromEntries(
      sized(entries, smallerFrom(local.local, quality)).map(({ id, url }) => [
        id,
        atLocalBase(url, local),
      ]),
    );
  })().catch(fallback);
}

/** Whether a device fetching from `base` gets songs as MP3 320. */
function smallerFrom(base: string, quality: CastQuality): boolean {
  if (quality === "automatic") return onAurralConnect(base);
  return quality === "mp3";
}

function sized(entries: CastEntry[], smaller: boolean): CastEntry[] {
  return smaller
    ? entries.map((entry) => ({ ...entry, url: entry.smaller ?? entry.url }))
    : entries;
}

async function throughRelay(entries: CastEntry[]): Promise<CastUrls> {
  const onServer = (url: string) => originOf(url) === relayOrigin;
  const wanted = new Set<string>();
  for (const { url, artwork } of entries) {
    const [upstream] = splitFragment(url);
    if (onServer(upstream)) wanted.add(upstream);
    if (artwork && onServer(artwork)) wanted.add(artwork);
  }
  const upstreams = [...wanted];
  const relayedUrls = await serially(() => castRelayUrls(upstreams));
  const relayedUrlOf = new Map(
    upstreams.map((url, i) => [url, relayedUrls[i]]),
  );
  return Object.fromEntries(
    entries.map(({ id, url, artwork }) => {
      const [upstream, fragment] = splitFragment(url);
      // A TV shows the cover, which it can't fetch from the server either.
      const art = artwork ? relayedUrlOf.get(artwork) : undefined;
      const after = [fragment, art ? `art=${encodeURIComponent(art)}` : ""]
        .filter(Boolean)
        .join("&");
      const relayedUrl = relayedUrlOf.get(upstream) ?? upstream;
      return [id, after ? `${relayedUrl}#${after}` : relayedUrl];
    }),
  );
}

function splitFragment(url: string): [string, string] {
  const hash = url.indexOf("#");
  return hash < 0 ? [url, ""] : [url.slice(0, hash), url.slice(hash + 1)];
}
