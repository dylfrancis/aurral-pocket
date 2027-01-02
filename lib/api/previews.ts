import { fetch } from "expo/fetch";
import {
  ApiError,
  api,
  buildAuthenticatedUrl,
  customHeadersFor,
} from "@/lib/api/client";
import { timeoutSignal } from "@/lib/timeout-signal";

export type PreviewLookup = {
  artist: string;
  title: string;
  album: string;
  /** Seconds, or 0 when unknown. Aurral finds no whole song without it. */
  duration: number;
  trackMbid: string | null;
};

/**
 * Aurral's own search ends after about 6 seconds, and then it fetches the start.
 * Apple players also wait for Aurral to fetch and repackage the whole song
 * (server timeout 30s), so leave room beyond that before giving up.
 */
const PREPARE_TIMEOUT_MS = 35_000;

const MBID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function lookupParams(song: PreviewLookup): Record<string, unknown> | null {
  if (!song.artist.trim() || !song.title.trim() || song.duration <= 0) {
    return null;
  }
  return {
    artistName: song.artist,
    trackName: song.title,
    albumName: song.album.trim() || undefined,
    // Aurral refuses the whole request over anything but an MBID.
    trackMbid:
      song.trackMbid && MBID.test(song.trackMbid) ? song.trackMbid : undefined,
    durationMs: Math.round(song.duration * 1000),
  };
}

/** Where the whole song streams from. Null when Aurral couldn't look it up. */
export function fullPreviewUrl(song: PreviewLookup): string | null {
  const params = lookupParams(song);
  return params && buildAuthenticatedUrl("/previews", params);
}

export function isFullPreviewUrl(url: string): boolean {
  return url.includes("/api/previews?");
}

/**
 * Has Aurral find the whole song and fetch its start, so the stream begins at
 * once. False when it has none; rejects when it gives no answer.
 */
export async function prepareFullPreview(
  song: PreviewLookup,
  signal?: AbortSignal,
): Promise<boolean> {
  const params = lookupParams(song);
  if (!params) return false;
  try {
    await api.get<void>("/previews", {
      params: { ...params, prepare: "buffer" },
      timeout: PREPARE_TIMEOUT_MS,
      signal,
    });
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return false;
    throw error;
  }
}

/** The server finds the song's clip by artist and title, as the web asks. */
export function clipSearchPath(
  artist: string,
  title: string,
  durationMs?: number | null,
): string {
  const length =
    durationMs && durationMs > 0 ? `&durationMs=${Math.round(durationMs)}` : "";
  return `/api/deezer/preview?artist=${encodeURIComponent(artist)}&track=${encodeURIComponent(title)}${length}`;
}

const CLIP_ANSWER_TIMEOUT_MS = 8_000;

/** Whether there's a clip at `url`. Rejects when nothing answers. */
export async function clipExists(url: string): Promise<boolean> {
  const timeout = timeoutSignal(CLIP_ANSWER_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { ...customHeadersFor(url), Range: "bytes=0-0" },
      // Aurral sends a clip it finds on to Apple, which must not get the
      // server's own headers.
      redirect: "manual",
      signal: timeout.signal,
    });
    return response.status < 400;
  } finally {
    timeout.clear();
  }
}
