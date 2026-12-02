import { useCallback } from "react";
import * as Burnt from "burnt";
import {
  addItemsToQueue,
  addToQueue,
  playAlbumFromTrack,
  playItemsNext,
  playNextInQueue,
} from "@/lib/player/player";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { isOffline } from "@/lib/offline/network";
import { canPlayNow } from "@/lib/offline/saved-library";
import type { PlayerAlbumContext, PlayerTrack } from "@/lib/player/track-item";
import type { Track } from "@/lib/types/library";

export type QueuePlace = "next" | "last";

export type QueueSong =
  | { track: Track; album: PlayerAlbumContext }
  | { item: PlayerTrack; album: PlayerAlbumContext };

/**
 * The queue and album-level play actions, with their user feedback. Every
 * action says what happened: a queue edit confirms itself with a toast, and
 * a failure explains itself instead of looking like a dead tap.
 */
export function useQueueActions() {
  const playNext = useCallback(
    (tracks: Track[], album: PlayerAlbumContext) =>
      confirmQueued(playNextInQueue(tracks, album), "Playing next"),
    [],
  );

  const addLast = useCallback(
    (tracks: Track[], album: PlayerAlbumContext) =>
      confirmQueued(addToQueue(tracks, album), "Added to queue"),
    [],
  );

  const playNextItems = useCallback(
    (items: PlayerTrack[], album: PlayerAlbumContext) =>
      confirmQueued(playItemsNext(items, album), "Playing next"),
    [],
  );

  const addItemsLast = useCallback(
    (items: PlayerTrack[], album: PlayerAlbumContext) =>
      confirmQueued(addItemsToQueue(items, album), "Added to queue"),
    [],
  );

  const queueSong = useCallback(
    (song: QueueSong, place: QueuePlace) => {
      if ("item" in song) {
        return place === "next"
          ? playNextItems([song.item], song.album)
          : addItemsLast([song.item], song.album);
      }
      return place === "next"
        ? playNext([song.track], song.album)
        : addLast([song.track], song.album);
    },
    [addItemsLast, addLast, playNext, playNextItems],
  );

  // Play means in order, so it turns shuffle off for the new queue.
  const playAlbum = useCallback(
    async (tracks: Track[], album: PlayerAlbumContext) => {
      const first = firstPlayable(tracks);
      if (!first) {
        toastNothingPlayable();
        return;
      }
      try {
        const started = await playAlbumFromTrack(tracks, first, album, {
          shuffle: false,
        });
        if (!started) toastNothingPlayable();
      } catch (error) {
        toastFailure(error);
      }
    },
    [],
  );

  // The play turns shuffle on, and the new queue comes out shuffled.
  const shuffleAlbum = useCallback(
    async (tracks: Track[], album: PlayerAlbumContext) => {
      const playable = tracks.filter(canPlay);
      if (playable.length === 0) {
        toastNothingPlayable();
        return;
      }
      const start = playable[Math.floor(Math.random() * playable.length)];
      try {
        const started = await playAlbumFromTrack(tracks, start, album, {
          shuffle: true,
        });
        if (!started) toastNothingPlayable();
      } catch (error) {
        toastFailure(error);
      }
    },
    [],
  );

  return {
    playNext,
    addToQueue: addLast,
    playItemsNext: playNextItems,
    addItemsToQueue: addItemsLast,
    queueSong,
    playAlbum,
    shuffleAlbum,
  };
}

async function confirmQueued(edit: Promise<number>, done: string) {
  try {
    const added = await edit;
    if (added > 0) {
      Burnt.toast({ title: done, preset: "done" });
      return;
    }
    toastNothingQueued();
  } catch (error) {
    toastFailure(error);
  }
}

function firstPlayable(tracks: Track[]): Track | null {
  return tracks.find(canPlay) ?? null;
}

function canPlay(track: Track): boolean {
  return !!track.streamPath && canPlayNow(track.id);
}

function toastNothingQueued(): void {
  if (isOffline()) {
    toastNotSaved();
    return;
  }
  // A song already queued goes in again, so only a missing file stops it.
  Burnt.toast({
    title: "Nothing to add",
    message: "Aurral has no readable files for these tracks.",
    preset: "error",
  });
}

function toastNothingPlayable(): void {
  if (isOffline()) {
    toastNotSaved();
    return;
  }
  Burnt.toast({
    title: "Cannot play this album",
    message:
      "Aurral has no file it can read for any track. Check that its music folder is mounted.",
    preset: "error",
  });
}

function toastFailure(error: unknown): void {
  Burnt.toast({
    title: "Playback failed",
    message: error instanceof Error ? error.message : String(error),
    preset: "error",
  });
}
