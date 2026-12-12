import type { RepeatMode } from "@/lib/player/player-state";
import type { QueueSection } from "@/lib/player/queue-edits";
import type { RadioStart, RadioStation } from "@/lib/player/radio";
import type { PlayerAlbumContext, PlayerTrack } from "@/lib/player/track-item";

/**
 * Where the facade's controls go while the phone controls another Aurral
 * player: every play, transport control and queue edit the listener makes.
 * What only the phone hears, such as the engine's own buttons, stays here.
 */
export type RemoteRoute = {
  togglePlayback(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seekTo(positionSeconds: number): Promise<void>;
  setShuffle(on: boolean): Promise<void>;
  setRepeatMode(mode: RepeatMode): Promise<void>;
  setAutoplay(on: boolean): Promise<void>;
  playQueueItem(entryId: string): Promise<void>;
  removeFromQueue(entryIds: readonly string[]): Promise<void>;
  clearFromQueue(
    entryIds: readonly string[],
    section: "added" | "source",
  ): Promise<void>;
  moveInQueue(
    entryId: string,
    beforeId: string | null,
    section: QueueSection,
  ): Promise<void>;
  /** False when nothing could be sent. */
  play(
    items: PlayerTrack[],
    startId: string,
    album: PlayerAlbumContext,
    shuffle: boolean | undefined,
  ): Promise<boolean>;
  /** How many were sent. */
  queue(
    items: PlayerTrack[],
    album: PlayerAlbumContext,
    where: "next" | "end",
  ): Promise<number>;
  startRadio(
    station: RadioStation,
    first: PlayerTrack | null,
  ): Promise<RadioStart>;
  playClip(item: PlayerTrack): Promise<void>;
  pauseClip(): Promise<void>;
  playInPlaceOfQueue(item: PlayerTrack): Promise<void>;
  returnToQueue(clipId?: string): Promise<void>;
  clipInPlaceOfQueue(): string | null;
};

let route: RemoteRoute | null = null;

/** Send the facade's controls to another player, or with null keep them here. */
export function setRemoteRoute(next: RemoteRoute | null): void {
  route = next;
}

/** Where the controls go, or null while the phone plays itself. */
export function remoteRoute(): RemoteRoute | null {
  return route;
}

/**
 * Run `start` against the phone's own player, as a command from another
 * player does, even while the phone controls a third. The facade reads the
 * route as a call starts, so only the synchronous start is needed.
 */
export function hereOnly<T>(start: () => T): T {
  const saved = route;
  route = null;
  try {
    return start();
  } finally {
    route = saved;
  }
}
