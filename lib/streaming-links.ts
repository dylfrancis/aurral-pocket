import type { SharePayload } from "expo-sharing";
import STREAMING_LINKS from "@/constants/streaming-links.json";
import { ApiError } from "@/lib/api/client";
import { hostOf } from "@/lib/url";
import { timeoutSignal } from "@/lib/timeout-signal";

/**
 * The services whose links Aurral's `GET /search/link` reads, with every host
 * Pocket takes their links from. `plugins/with-streaming-links.js` makes the
 * Android link filters from the same JSON.
 */
export const LINK_SERVICES = STREAMING_LINKS.map(
  ({ name, hosts, shortHosts }) => ({ name, hosts: [...hosts, ...shortHosts] }),
);

export type LinkService = (typeof LINK_SERVICES)[number];

/**
 * Hosts Aurral refuses, which Spotify and Deezer share instead of the full
 * link. Pocket follows them first.
 */
const SHORT_LINK_HOSTS: ReadonlySet<string> = new Set(
  STREAMING_LINKS.flatMap(({ shortHosts }) => shortHosts),
);

/** A short link that doesn't answer in this long is sent to Aurral as is. */
const SHORT_LINK_TIMEOUT_MS = 8_000;

/**
 * A full link inside a short link's page, for when the page doesn't redirect:
 * Spotify's short links come from Branch, which can answer with a page that
 * names the link instead.
 */
const FULL_LINK_IN_PAGE =
  /https:\/\/(?:open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:album|track|artist)\/[A-Za-z0-9]{22}|(?:www\.)?deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:album|track|artist)\/\d+)/i;

/** The scheme URL expo-sharing opens Pocket with after a share. */
const SHARE_INTO_URL = /^aurralpocket:\/\/expo-sharing\/?(?:[?#].*)?$/i;

const TRAILING_PUNCTUATION = /[.,;:!?)\]}>"'”’»]+$/;

export function serviceOf(url: string): LinkService | null {
  const host = hostOf(url);
  return LINK_SERVICES.find(({ hosts }) => hosts.includes(host)) ?? null;
}

/** A web link to one of the services' hosts, as Android hands one over. */
export function isStreamingLinkUrl(url: string): boolean {
  return serviceOf(url) !== null;
}

/** Pocket opened by expo-sharing, after someone shared to it. */
export function isShareIntoUrl(url: string): boolean {
  return SHARE_INTO_URL.test(url);
}

/**
 * The first web link in shared text, such as "Listen to Blinding Lights on
 * Spotify: https://…", without the punctuation a sentence puts after it.
 */
export function firstLinkIn(text: string): string | null {
  const match = /https?:\/\/[^\s<>"]+/i.exec(text);
  return match ? match[0].replace(TRAILING_PUNCTUATION, "") : null;
}

/**
 * The link a share carries. A share can hold a link and its text; the link
 * comes first, then the first link in any text.
 */
export function linkFromSharePayloads(
  payloads: readonly SharePayload[],
): string | null {
  const urlPayload = payloads.find((payload) => payload.shareType === "url");
  if (urlPayload?.value) {
    const link = firstLinkIn(urlPayload.value);
    if (link) return link;
  }
  for (const payload of payloads) {
    if (payload.shareType !== "text") continue;
    const link = firstLinkIn(payload.value);
    if (link) return link;
  }
  return null;
}

/**
 * The full link behind a short link, or the link itself. A short link that
 * can't be followed goes to Aurral as is, which refuses it with its own
 * message.
 */
export async function expandShortLink(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!SHORT_LINK_HOSTS.has(hostOf(url))) return url;
  const timeout = timeoutSignal(SHORT_LINK_TIMEOUT_MS, signal);
  try {
    const response = await fetch(url, { signal: timeout.signal });
    const landed = response.url ?? "";
    // A short link can also send a phone to the App Store.
    if (isStreamingLinkUrl(landed) && !SHORT_LINK_HOSTS.has(hostOf(landed))) {
      return landed;
    }
    const page = await response.text();
    return FULL_LINK_IN_PAGE.exec(page)?.[0] ?? url;
  } catch (error) {
    if (signal?.aborted) throw error;
    return url;
  } finally {
    timeout.clear();
  }
}

export type LinkFailure = { title: string; message: string };

/**
 * A link that couldn't be opened, with the link Aurral was asked about: the
 * full one when a short link was followed. `reason` is what failed.
 */
export class LinkLookupError extends Error {
  constructor(
    readonly url: string,
    readonly reason: unknown,
  ) {
    super("Couldn't open the link");
    this.name = "LinkLookupError";
  }
}

/** A share expo-sharing couldn't read back. */
export const UNREADABLE_SHARE: LinkFailure = {
  title: "Couldn't read the share",
  message: "Please share it again.",
};

/**
 * What the sheet says when a link can't be opened. Aurral's own message names
 * the service and the reason, except for a link it doesn't take: that one is
 * written for the web's paste box ("Enter a Spotify … link").
 */
export function linkFailure(
  sharedUrl: string | null,
  error: unknown,
): LinkFailure {
  const url = error instanceof LinkLookupError ? error.url : sharedUrl;
  const reason = error instanceof LinkLookupError ? error.reason : error;
  const code = reason instanceof ApiError ? reason.errorCode : undefined;
  const service = url ? serviceOf(url) : null;
  const serviceName = service ? `${service.name} ` : "";
  if (url && SHORT_LINK_HOSTS.has(hostOf(url))) {
    return {
      title: "Couldn't open the link",
      message: `The ${serviceName}short link couldn't be followed. Check your connection and try again.`,
    };
  }
  if (!url || code === "LINK_UNSUPPORTED") {
    return {
      title: "Aurral can't open this link",
      message: service
        ? "It opens albums, songs and artists, not playlists or other pages."
        : "It opens album, song and artist links from Spotify, Apple Music, YouTube Music, TIDAL, Deezer and song.link.",
    };
  }
  if (reason instanceof ApiError && !reason.isNetworkError && code) {
    return { title: "Couldn't open the link", message: reason.message };
  }
  return {
    title: "Couldn't open the link",
    message:
      reason instanceof ApiError && reason.isNetworkError
        ? "Aurral couldn't be reached. Please try again."
        : "Please try again.",
  };
}

export type ServiceLinkState = "on" | "off" | "some";

/**
 * Whether a service's links open Pocket on Android: on when every one of its
 * sites is turned on under App info › Open by default, some when only part
 * are, as for Spotify's links without its short links.
 */
export function serviceLinkState(
  service: LinkService,
  states: { allowed: boolean; hosts: Record<string, string> },
): ServiceLinkState {
  if (!states.allowed) return "off";
  const onCount = service.hosts.filter(
    (host) => states.hosts[host] && states.hosts[host] !== "none",
  ).length;
  if (onCount === 0) return "off";
  return onCount === service.hosts.length ? "on" : "some";
}
