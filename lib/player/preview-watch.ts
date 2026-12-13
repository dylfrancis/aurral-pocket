import { notifyError } from "@/lib/feedback";
import {
  clipInPlaceOfQueue,
  controlledDevice,
  next,
  onListenerPause,
  onPlaybackFailed,
  onPlaybackStateChange,
  onProgress,
  onTrackStarted,
  pause,
  playInPlaceOfQueue,
  returnToQueue,
  trackHere,
} from "@/lib/player/player";
import { notePlayer } from "@/lib/player/player-log";
import { queueEntryId, type PlayerClip } from "@/lib/player/track-item";

/**
 * A clip that can't load doesn't leave the player stuck on it: the app says so
 * and moves on. A clip in the queue's place gives the queue back, paused; a
 * clip in a queue, as Top Tracks plays, gives way to the next song.
 */

/**
 * Well past a clip's usual start, which takes about a second, and short of
 * the engine's own retries of a stream that fails, which can take longer or
 * never end in an error.
 */
const START_DEADLINE_MS = 5_000;

/**
 * Seconds of the clip's own sound that show it plays. A stream that fails
 * can read as playing, and even move a little, before it stops.
 */
const PLAYED_SECONDS = 1;

/** Clips in a queue that fail one after another before the player pauses. */
const FAILURES_IN_A_ROW = 3;

const FAILED = "Couldn't load preview";

type Watched = {
  entryId: string;
  /** Played in the queue's place, rather than as a song of the queue. */
  inPlace: boolean;
};

/** The clip being watched until it plays. */
let watched: Watched | null = null;
/** The listener paused it before it played, so it waits for them. */
let held = false;
/** The engine has begun loading it, so a stop now is its own. */
let loading = false;
let deadline: ReturnType<typeof setTimeout> | null = null;
/** The last clip played in the queue's place from a page. */
let startedHere: string | null = null;
let failuresInARow = 0;
let wired = false;

function clearDeadline(): void {
  if (deadline) clearTimeout(deadline);
  deadline = null;
}

function unwatch(): void {
  watched = null;
  held = false;
  loading = false;
  clearDeadline();
}

/** Whether `entryId` is what the phone plays now. */
function isCurrent(entryId: string): boolean {
  const current = trackHere();
  return (
    clipInPlaceOfQueue() === entryId ||
    (current !== null && queueEntryId(current) === entryId)
  );
}

function watch(entry: Watched): void {
  watched = entry;
  held = false;
  loading = false;
  notePlayer(
    `preview watched inPlace=${entry.inPlace} remote=${controlledDevice() !== null}`,
  );
  arm(entry);
}

/** Gives the clip START_DEADLINE_MS from now to be heard. */
function arm(entry: Watched): void {
  clearDeadline();
  // A device this phone controls plays it, and reports nothing here.
  if (controlledDevice() !== null) return;
  deadline = setTimeout(() => {
    deadline = null;
    if (watched !== entry) return;
    const current = isCurrent(entry.entryId);
    notePlayer(`preview had no sound in time current=${current}`);
    // Something else may have taken its place since.
    if (current) giveWay(entry);
    else unwatch();
  }, START_DEADLINE_MS);
}

/** Says so, then moves on from the clip. */
function giveWay(entry: Watched): void {
  unwatch();
  notifyError(FAILED);
  if (entry.inPlace) {
    // Paused. Nothing changes if the player has given it back already.
    void returnToQueue(entry.entryId).catch(() => {});
    return;
  }
  failuresInARow++;
  // Every clip failing, as when the clips' source is down, stops here.
  if (failuresInARow >= FAILURES_IN_A_ROW) {
    failuresInARow = 0;
    void pause().catch(() => {});
    return;
  }
  void next().catch(() => {});
}

/** Starts watching clips. Once for the app; later calls do nothing. */
export function watchPreviews(): void {
  if (wired) return;
  wired = true;
  // Clips in a queue, which nothing here started. A late report about the
  // song a clip replaced isn't what plays now, so it changes nothing.
  onTrackStarted((track) => {
    const entryId = queueEntryId(track);
    if (entryId === watched?.entryId || !isCurrent(entryId)) return;
    if (track.isPreview) {
      watch({ entryId, inPlace: clipInPlaceOfQueue() === entryId });
    } else {
      unwatch();
    }
  });
  onProgress(({ track, position }) => {
    if (position < PLAYED_SECONDS) return;
    if (queueEntryId(track) === watched?.entryId) {
      notePlayer("preview plays");
      failuresInARow = 0;
      unwatch();
    } else if (!track.isPreview) {
      failuresInARow = 0;
    }
  });
  // The engine reports the listener's pause as it does a stream that stops,
  // so the clip waits until it plays or loads again, with its time anew.
  onListenerPause(() => {
    if (!watched || !isCurrent(watched.entryId)) return;
    notePlayer("preview paused by the listener");
    held = true;
    clearDeadline();
  });
  onPlaybackStateChange((state) => {
    if (!watched) return;
    if (state === "playing" || state === "buffering") {
      loading = true;
      if (held) {
        held = false;
        if (isCurrent(watched.entryId)) arm(watched);
      }
      return;
    }
    // Stopped once it began loading, and not by the listener, before any of
    // it was heard: it couldn't load. Before it began, the stop is the song
    // it replaced.
    if (!loading || held || !isCurrent(watched.entryId)) return;
    notePlayer(`preview stopped before it played state=${state}`);
    giveWay(watched);
  });
  onPlaybackFailed(() => {
    if (!watched) return;
    const current = isCurrent(watched.entryId);
    notePlayer(`preview failed on the engine current=${current}`);
    if (current) giveWay(watched);
    else unwatch();
  });
}

/**
 * Plays a song's clip in the queue's place, which comes back paused once the
 * clip ends or can't load.
 */
export function playPreview(clip: PlayerClip): Promise<void> {
  watchPreviews();
  const entry = { entryId: clip.id, inPlace: true };
  startedHere = clip.id;
  watch(entry);
  return playInPlaceOfQueue(clip).catch(() => {
    notePlayer("preview couldn't start");
    if (watched === entry) giveWay(entry);
  });
}

/**
 * Ends a clip a page played in the queue's place, if it still plays and its
 * id begins with `prefix`, giving the queue back.
 */
export function stopPreview(prefix = ""): void {
  const clipId = startedHere;
  if (!clipId?.startsWith(prefix) || clipInPlaceOfQueue() !== clipId) return;
  startedHere = null;
  if (watched?.entryId === clipId) unwatch();
  void returnToQueue(clipId).catch(() => {});
}
