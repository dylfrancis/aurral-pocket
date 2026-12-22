import { useSyncExternalStore } from "react";
import { TrackPlayer } from "react-native-nitro-player";
import { createListeners } from "@/lib/listeners";
import { entryIdOf, player } from "@/lib/player/player-state";
import {
  onPlayerHereChange,
  useControlledDevice,
} from "@/lib/player/player-store";
import { sourceEndIndex } from "@/lib/player/queue-edits";

/**
 * The sleep timer runs in the engine, as the phone stops the app's own timers
 * in the background. This keeps what the app shows of it.
 */

/** What the queue plays that has an end to stop at. */
export type SleepSource = "album" | "playlist";

export type SleepTimer =
  { until: "time"; endsAt: number } | { until: "song" | SleepSource };

/** Seconds of fading out before a timed stop. */
const FADE_SECONDS = 10;
const MINUTE_MS = 60_000;

let timer: SleepTimer | null = null;
let stopAfterEntryId: string | null = null;
const listeners = createListeners();

function setTimer(next: SleepTimer | null): void {
  timer = next;
  if (!next || next.until === "time" || next.until === "song") {
    stopAfterEntryId = null;
  }
  listeners.emit();
}

/** Shows the timer, and takes it back if the engine refuses it. */
function start(next: SleepTimer, engineCall: Promise<void>): void {
  setTimer(next);
  engineCall.catch(() => {
    if (timer === next) setTimer(null);
  });
}

function sleepAt(endsAt: number): void {
  const seconds = (endsAt - Date.now()) / 1000;
  start(
    { until: "time", endsAt },
    TrackPlayer.sleepAfter(seconds, FADE_SECONDS),
  );
}

/** Fade out and pause `minutes` from now, playing or not. */
export function sleepAfter(minutes: number): void {
  sleepAt(Date.now() + minutes * MINUTE_MS);
}

export function addSleepMinutes(minutes: number): void {
  if (timer?.until !== "time") return;
  sleepAt(Math.max(timer.endsAt, Date.now()) + minutes * MINUTE_MS);
}

/** Pause at the end of the song, or of whichever one is skipped to. */
export function sleepAtSongEnd(): void {
  start({ until: "song" }, TrackPlayer.sleepAtTrackEnd());
}

/** Pause at the end of the album or playlist, before Autoplay. */
export function sleepAtSourceEnd(): void {
  aimAtSourceEnd();
}

export function turnOffSleepTimer(): void {
  if (!timer) return;
  setTimer(null);
  void TrackPlayer.clearSleepTimer().catch(() => {});
}

/**
 * The album or playlist playing. Null when it has no end of its own: a station,
 * Autoplay's songs or a lone song.
 */
function sleepSource(): SleepSource | null {
  const album = player.queueAlbumContext;
  if (!album || player.queueStation || player.standIn) return null;
  if (player.displayedTrack?.autoplay) return null;
  const songs = player.queueOrder.filter(
    (item) => !item.added && !item.autoplay,
  );
  if (songs.length < 2) return null;
  if (album.playlistId) return "playlist";
  return album.albumRef || album.albumMbid ? "album" : null;
}

function aimAtSourceEnd(): void {
  const source = sleepSource();
  if (!source) {
    sleepAtSongEnd();
    return;
  }
  const currentId = entryIdOf(player.displayedTrack);
  const endIndex = sourceEndIndex(player.queueOrder, currentId);
  // Repeat One never gets past its song.
  const stopAfter =
    player.repeatMode === "one"
      ? currentId
      : entryIdOf(player.queueOrder[endIndex - 1] ?? null);
  if (stopAfter === null) return;
  if (stopAfter !== stopAfterEntryId) {
    start({ until: source }, TrackPlayer.sleepAtTrackEnd(stopAfter));
    stopAfterEntryId = stopAfter;
  } else if (timer?.until !== source) {
    setTimer({ until: source });
    stopAfterEntryId = stopAfter;
  }
}

/** After the queue, its current track or repeat changed. */
export function followQueueToSleep(): void {
  if (timer?.until !== "album" && timer?.until !== "playlist") return;
  // A clip in the queue's place gives the queue back.
  if (player.standIn || player.queueOrder.length === 0) return;
  aimAtSourceEnd();
}

/** The engine's timer ended, just before it reports the pause it brings. */
export function sleepTimerEnded(): void {
  player.stoppedToSleep = true;
  // What a hold paused stays paused.
  player.claimPausedByHold = null;
  setTimer(null);
}

const getSleepTimer = () => timer;

/** Null with none running, and while the phone controls another device. */
export function useSleepTimer(): SleepTimer | null {
  const running = useSyncExternalStore(
    listeners.add,
    getSleepTimer,
    getSleepTimer,
  );
  return useControlledDevice() ? null : running;
}

/** What "End of …" can stop at. Null when only the song has an end. */
export function useSleepSource(): SleepSource | null {
  return useSyncExternalStore(onPlayerHereChange, sleepSource, sleepSource);
}
