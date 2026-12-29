import {
  queueEntryId,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { RadioStation } from "@/lib/player/radio";
import type { SavedQueue } from "@/lib/player/saved-queue";
import { createSerialQueue } from "@/lib/serial-queue";

/** Repeat as the app speaks it. "all" repeats the queue, "one" the track. */
export type RepeatMode = "off" | "all" | "one";

/** What playback is doing, as the facade speaks it. */
export type PlaybackState = "playing" | "paused" | "buffering" | "stopped";

/** Progress through the current track, for play-history recording. */
export type PlaybackProgress = {
  track: PlayerTrack;
  /** Seconds into the track. */
  position: number;
  /** Track length in seconds. Zero while the engine does not know it yet. */
  duration: number;
  /** The engine marked this report as following a seek. */
  seeked: boolean;
};

/** Position within the current track, in seconds, for progress displays. */
export type TrackProgress = { position: number; duration: number };

/** `cleared` marks one that went with its whole section, and may come back. */
export type RemovedTrack = PlayerTrack & { cleared?: true };

export type QueueToLoad = {
  items: PlayerTrack[];
  original: PlayerTrack[];
  current: PlayerTrack;
  position: number;
  duration: number;
  album: PlayerAlbumContext;
  station: RadioStation | null;
  shuffle: boolean;
  repeat: RepeatMode;
  play: boolean;
};

/** A queue a clip set aside, with the songs the listener removed from it. */
export type SetAsideQueue = Omit<QueueToLoad, "repeat" | "play"> & {
  removed: RemovedTrack[];
};

/** Where a restored queue starts from, until playback moves it. */
export type PendingSeek = {
  trackId: string;
  position: number;
  duration: number;
  /** A rebuilt queue that was playing, so no tap on play will send the seek. */
  resumesPlaying?: boolean;
  /** A new play starting partway, as a played-out queue's last track again. */
  newPlay?: boolean;
};

/**
 * The facade's queue and playback state. It's one object so that each of the
 * facade's modules can change it: a module-level `let` can only be assigned
 * by its own module.
 */
type PlayerState = {
  currentPlaylistId: string | null;
  /**
   * The queue as the facade arranged it. The engine has no shuffle of its own,
   * so the facade remembers both the order it last applied and the original
   * album order that unshuffle restores.
   */
  queueOrder: PlayerTrack[];
  originalOrder: PlayerTrack[];
  /** Shuffle survives queue rebuilds — a new play comes out shuffled too. */
  shuffleOn: boolean;
  /** Repeat lives in the engine; this mirror is what the UI reads. */
  repeatMode: RepeatMode;
  /** The station the queue plays. Null for any other queue. */
  queueStation: RadioStation | null;
  /** Removed by the listener; this queue's station and Autoplay leave them out. */
  removedFromQueue: RemovedTrack[];
  /**
   * Counts every replacement of the queue as soon as it's known: a tap counts
   * when it's made, not when it runs. A station's first batch that lands after
   * one stays out.
   */
  queueClaims: number;
  /**
   * The engine's last move onto a track, and how many there have been, so a
   * source still on its way can tell whether its track still plays.
   */
  lastTrackChange: { count: number; entryId: string | null };
  /**
   * The conversion or preview stream the engine holds for the track it's on,
   * and that queue entry. It never loads a conversion early, beside a fetch.
   */
  streamed: { entryId: string; url: string } | null;
  /** Where the current track last started, restarted or was moved to. */
  playingFrom: { entryId: string; position: number } | null;
  /** Restarts of the current track's failed stream since it last played on. */
  streamRestarts: number;
  /**
   * Tracks moved past since one last got its source, by playlist and queue
   * entry, so a queue that can't be converted or previewed at all stops after
   * one pass.
   */
  readonly skippedForSource: Set<string>;
  /**
   * Counts the plays the listener starts here. The engine reports playing only
   * after a play starts, and a check for another device's queue must not take
   * the place of one in that gap.
   */
  listenerPlays: number;
  /**
   * The clip playing in the queue's place, and the queue it set aside: null when
   * there was none. Cleared once the queue is back, and by anything else that
   * replaces the clip, which would have replaced the queue too.
   */
  standIn: { clipId: string; queue: SetAsideQueue | null } | null;
  /**
   * The engine doesn't repeat a clip in the queue's place, so the clip ends and
   * the queue comes back. The controls still show the queue's mode.
   */
  repeatHeldOff: boolean;
  /** The listener's own queue from before a preview clip, for the next queue. */
  addedBeforeClip: PlayerTrack[];
  /** The queue and track the last top-up was for, so each asks once. */
  lastTopUpKey: string | null;
  playbackHoldCount: number;
  /**
   * The queue claim that was playing when a hold paused it, for
   * resumeAfterHold. Cleared once anything plays outside a hold.
   */
  claimPausedByHold: number | null;
  /** The current track per the last track-change event. */
  currentEventTrack: PlayerTrack | null;
  /**
   * The last progress report, for spotting a pause that is really the end and a
   * repeat that has looped the track.
   */
  lastProgress: PlaybackProgress | null;
  /**
   * The track the player UI shows. It follows the track-change events, but
   * unlike currentEventTrack it survives the natural end of the last track —
   * a finished queue still shows what just played, paused at its start or
   * wherever a scrub moved it.
   */
  displayedTrack: PlayerTrack | null;
  /** The album behind the current queue, for the queue snapshot. */
  queueAlbumContext: PlayerAlbumContext | null;
  /**
   * What playback is doing: the engine's state, or buffering while a preview
   * waits for its source, which the engine takes for a stop.
   */
  playbackState: PlaybackState;
  /** The engine's state per its last state-change event. */
  engineState: PlaybackState;
  /** Whether the listener means the current track to play, once it can. */
  wantsPlay: boolean;
  /**
   * True after the queue plays out. The engine has let go of the last track,
   * so resume would produce silence and a seek has nothing to move. The track
   * is shown paused at the position kept here instead, and the toggle plays it
   * again from there. Cleared the moment any track starts.
   */
  endedAtQueueEnd: boolean;
  /**
   * A sleep timer stopped the player, so nothing that carries on after the
   * queue's end may start it. Until something plays.
   */
  stoppedToSleep: boolean;
  /**
   * Progress at whole-second resolution. The engine ticks several times a
   * second; replacing this snapshot only when a display would change keeps
   * the progress hook's consumers to one render per second.
   */
  progressSnapshot: TrackProgress;
  pendingRestoreSeek: PendingSeek | null;
  lastSavedPosition: number;
  /** The last whole save, and the queueOrder it was made from. */
  lastSaved: { record: SavedQueue; order: PlayerTrack[] } | null;
  /** Writes run one at a time, so a burst of changes cannot land out of order. */
  lastSave: Promise<void>;
  restoringQueue: boolean;
  /** Ends the restores under way as their account is left. */
  restoreAbort: AbortController;
  casting: boolean;
};

/**
 * Plays, queue edits and restores, run one at a time in the order asked, so
 * each starts from the engine as the one before left it.
 */
export const inTurn = createSerialQueue();

export const player: PlayerState = {
  currentPlaylistId: null,
  queueOrder: [],
  originalOrder: [],
  shuffleOn: false,
  repeatMode: "off",
  queueStation: null,
  removedFromQueue: [],
  queueClaims: 0,
  lastTrackChange: { count: 0, entryId: null },
  streamed: null,
  playingFrom: null,
  streamRestarts: 0,
  skippedForSource: new Set(),
  listenerPlays: 0,
  standIn: null,
  repeatHeldOff: false,
  addedBeforeClip: [],
  lastTopUpKey: null,
  playbackHoldCount: 0,
  claimPausedByHold: null,
  currentEventTrack: null,
  lastProgress: null,
  displayedTrack: null,
  queueAlbumContext: null,
  playbackState: "stopped",
  engineState: "stopped",
  wantsPlay: false,
  endedAtQueueEnd: false,
  stoppedToSleep: false,
  progressSnapshot: { position: 0, duration: 0 },
  pendingRestoreSeek: null,
  lastSavedPosition: 0,
  lastSaved: null,
  lastSave: Promise.resolve(),
  restoringQueue: false,
  restoreAbort: new AbortController(),
  casting: false,
};

export function entryIdOf(item: PlayerTrack | null): string | null {
  return item ? queueEntryId(item) : null;
}

/** Where the entry with queue id `entryId` sits in the queue, or -1. */
export function entryIndex(entryId: string | null): number {
  return player.queueOrder.findIndex((item) => queueEntryId(item) === entryId);
}

/** Playing, or buffering on the way to it. */
export function isPlaybackActive(): boolean {
  return (
    player.playbackState === "playing" || player.playbackState === "buffering"
  );
}

/**
 * Seconds into the current track, as of the engine's last report. For a
 * display that keeps its own clock between reports, which come once a second.
 */
export function currentPosition(): number {
  return player.lastProgress?.position ?? player.progressSnapshot.position;
}

/**
 * The current track and up to `ahead` after it. Repeat all wraps around to the
 * top.
 */
export function currentAndNext(ahead: number): PlayerTrack[] {
  const index = entryIndex(entryIdOf(player.displayedTrack));
  if (index < 0) return [];
  const following = player.queueOrder.slice(index);
  if (player.repeatMode === "all") {
    following.push(...player.queueOrder.slice(0, index));
  }
  return following.slice(0, 1 + ahead);
}

/** Repeat all wraps around to the top. */
export function trackAfter(current: PlayerTrack): PlayerTrack | null {
  const index = entryIndex(queueEntryId(current));
  if (index < 0) return null;
  const at =
    index + 1 < player.queueOrder.length
      ? index + 1
      : player.repeatMode === "all"
        ? 0
        : -1;
  return at >= 0 && at !== index ? player.queueOrder[at] : null;
}
