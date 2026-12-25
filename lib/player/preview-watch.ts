import { isOffline } from "@/lib/offline/network";
import {
  failPreview,
  isPlaybackActive,
  onListenerPause,
  onPlaybackStateChange,
  onPreviewLoading,
  onProgress,
  onTrackStarted,
} from "@/lib/player/player";
import { notePlayer } from "@/lib/player/player-log";
import { queueEntryId } from "@/lib/player/track-item";

/*
 * Watches each preview until it's heard, so a stream that gives neither sound
 * nor an error doesn't leave the player stuck on it.
 */

/**
 * Well past a stream's usual start, since Aurral has fetched it by then, and
 * past most of the engine's own retries, which can go on with no error.
 */
const START_DEADLINE_MS = 8_000;

/**
 * Seconds of sound that show it plays. A stream that fails can read as
 * playing, and even move a little, before it stops.
 */
const PLAYED_SECONDS = 1;

/** The preview being watched until it's heard, by queue entry. */
let watched: string | null = null;
/** The listener paused it before it was heard, so it waits for them. */
let held = false;
let deadline: ReturnType<typeof setTimeout> | null = null;
let wired = false;

function clearDeadline(): void {
  if (deadline) clearTimeout(deadline);
  deadline = null;
}

function unwatch(): void {
  watched = null;
  held = false;
  clearDeadline();
}

function startDeadline(entryId: string): void {
  clearDeadline();
  deadline = setTimeout(() => {
    deadline = null;
    if (watched !== entryId) return;
    // Nothing loads with no connection, so its time starts again.
    if (isOffline()) {
      startDeadline(entryId);
      return;
    }
    // Paused outside the app, as from the lock screen.
    if (!isPlaybackActive()) {
      held = true;
      return;
    }
    notePlayer("preview had no sound in time");
    unwatch();
    failPreview(entryId);
  }, START_DEADLINE_MS);
}

/** Starts watching previews. Once for the app; later calls do nothing. */
export function watchPreviews(): void {
  if (wired) return;
  wired = true;
  onPreviewLoading((entryId) => {
    watched = entryId;
    held = false;
    startDeadline(entryId);
  });
  onTrackStarted((track) => {
    if (queueEntryId(track) !== watched) unwatch();
  });
  onProgress(({ track, position }) => {
    if (position >= PLAYED_SECONDS && queueEntryId(track) === watched) {
      notePlayer("preview plays");
      unwatch();
    }
  });
  // The engine reports the listener's pause as it does a stream that stops,
  // so the preview waits until it plays or loads again, with its time anew.
  onListenerPause(() => {
    if (!watched) return;
    held = true;
    clearDeadline();
  });
  onPlaybackStateChange((state) => {
    if (!watched || !held) return;
    if (state !== "playing" && state !== "buffering") return;
    held = false;
    startDeadline(watched);
  });
}
