import { useSyncExternalStore } from "react";
import {
  clipExists,
  fullPreviewUrl,
  isFullPreviewUrl,
  prepareFullPreview,
} from "@/lib/api/previews";
import { authenticatedClipUrl } from "@/lib/api/client";
import { createListeners } from "@/lib/listeners";
import { notePlayer } from "@/lib/player/player-log";
import type { PlayerTrack } from "@/lib/player/track-item";

/*
 * What each song the Library doesn't have plays: the whole song, which Aurral
 * finds on YouTube, or its thirty-second clip, or nothing. Aurral takes a few
 * seconds to say, so each song is asked about as the player reaches it.
 */

export type PreviewSource = "full" | "clip" | "none";

/** What a song's source is kept under. `duration` is the whole song's. */
export type PreviewedSong = Pick<PlayerTrack, "artist" | "title" | "duration">;
type PreviewTrack = PreviewedSong &
  Pick<PlayerTrack, "album" | "trackMbid" | "clipPath">;

/** As long as Aurral keeps what it found. */
const KEPT_MS = 5 * 60_000;

const found = new Map<string, { source: PreviewSource; at: number }>();
const asking = new Map<string, Promise<PreviewSource | null>>();
const changeListeners = createListeners();
/** Counts accounts left, so an answer for the last one isn't kept. */
let session = 0;

function keyOf({ artist, title, duration }: PreviewedSong): string {
  return [artist.trim(), title.trim(), Math.round(duration)]
    .join("\u0001")
    .toLowerCase();
}

/** Null until Aurral has said, and again once that's too old to count on. */
export function knownPreviewSource(song: PreviewedSong): PreviewSource | null {
  const known = found.get(keyOf(song));
  return known && Date.now() - known.at < KEPT_MS ? known.source : null;
}

function remember(song: PreviewedSong, source: PreviewSource): void {
  found.set(keyOf(song), { source, at: Date.now() });
  changeListeners.emit();
}

/** The song's stream or clip, once that's known. Null with neither. */
export function previewUrl(track: PreviewTrack): string | null {
  switch (knownPreviewSource(track)) {
    case "full":
      return fullPreviewUrl(track);
    case "clip":
      return track.clipPath ? authenticatedClipUrl(track.clipPath) : null;
    default:
      return null;
  }
}

/** Whether `url` plays a preview's clip, not the whole song or a file. */
export function isClipUrl(url: string): boolean {
  return !url.startsWith("/") && !isFullPreviewUrl(url);
}

/** Asks Aurral what the song plays. Null when it gave no answer. */
export function findPreviewSource(
  track: PreviewTrack,
): Promise<PreviewSource | null> {
  const known = knownPreviewSource(track);
  if (known) return Promise.resolve(known);
  const key = keyOf(track);
  const underWay = asking.get(key);
  if (underWay) return underWay;
  const askedIn = session;
  const answer = lookUp(track)
    .then((source) => {
      if (!source || askedIn !== session) return null;
      notePlayer(`preview looked up source=${source}`);
      remember(track, source);
      return source;
    })
    .catch(() => null)
    .finally(() => {
      if (asking.get(key) === answer) asking.delete(key);
    });
  asking.set(key, answer);
  return answer;
}

let lookingUp = false;
/** Hands the lookup waiting its turn, or passes it over. */
let waiting: ((turn: boolean) => void) | null = null;

/**
 * One lookup at a time: past two at once, from everyone, Aurral answers that
 * there's no such song. Only the newest waits. Null for one passed over.
 */
async function inLookupTurn<T>(lookup: () => Promise<T>): Promise<T | null> {
  if (lookingUp) {
    waiting?.(false);
    const turn = await new Promise<boolean>((resolve) => {
      waiting = resolve;
    });
    if (!turn) return null;
  }
  lookingUp = true;
  try {
    return await lookup();
  } finally {
    const next = waiting;
    waiting = null;
    if (next) next(true);
    else lookingUp = false;
  }
}

async function lookUp(track: PreviewTrack): Promise<PreviewSource | null> {
  const whole = await inLookupTurn(() =>
    // No answer about the whole song still leaves the clip.
    prepareFullPreview(track).catch(() => false),
  );
  if (whole === null) return null;
  if (whole) return "full";
  const clip = track.clipPath ? authenticatedClipUrl(track.clipPath) : null;
  return clip && (await clipExists(clip)) ? "clip" : "none";
}

/**
 * The player couldn't play what Aurral named: a whole song gives way to its
 * clip, and a clip to nothing. Returns what's left.
 */
export function rejectPreviewSource(
  track: PreviewTrack,
  failed: PreviewSource,
): PreviewSource {
  const left = failed === "full" && track.clipPath ? "clip" : "none";
  remember(track, left);
  return left;
}

/** Leaving an account drops what's known: another server finds its own. */
export function forgetPreviewSources(): void {
  session++;
  asking.clear();
  found.clear();
  changeListeners.emit();
}

/** Whether Aurral found nothing to play for a song, for its row to gray. */
export function useHasNoPreview(song: PreviewedSong | null): boolean {
  const read = () => song !== null && found.get(keyOf(song))?.source === "none";
  return useSyncExternalStore(changeListeners.add, read, read);
}
