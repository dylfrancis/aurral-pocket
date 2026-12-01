import { useSyncExternalStore } from "react";
import * as Burnt from "burnt";
import {
  createAudioPlayer,
  type AudioPlayer,
  type AudioStatus,
} from "expo-audio";
import { IS_ANDROID } from "@/constants/platform";
import { buildAuthenticatedUrl, customHeadersFor } from "@/lib/api/client";
import { getStagingStreamPath } from "@/lib/api/flow";
import {
  isPlaybackActive,
  onPlaybackStateChange,
  pause,
} from "@/lib/player/player";

/**
 * Plays a download awaiting review from the file Aurral holds for it, so the
 * user can hear whether the right song was found before approving it.
 *
 * It runs on a player of its own, beside the engine, because the engine holds
 * one playlist and playing anything there replaces the queue. A preview only
 * pauses the song, and the song stays paused until the user plays it again.
 * Anything the engine starts, that song included, ends the preview. One
 * preview plays at a time.
 */

export type ReviewPreviewStatus = "idle" | "loading" | "playing" | "paused";

type Preview = {
  jobId: string;
  player: AudioPlayer;
  status: Exclude<ReviewPreviewStatus, "idle">;
  /** From 0 to 1; zero while the length is unknown. */
  progress: number;
  /** Until the first sound, a preview that isn't playing is loading. */
  hasPlayed: boolean;
  /** False once the user pauses it, so a buffering pause doesn't spin. */
  wantsPlay: boolean;
  unsubscribe: () => void;
};

let preview: Preview | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

/**
 * Android has no ALAC decoder, and an .m4a may hold ALAC, so Android asks for
 * Aurral's FLAC copy of one, as the player does for Library tracks.
 */
const MAY_BE_ALAC = /\.(m4a|mp4)$/i;

function previewUrl(jobId: string, filename: string | null): string | null {
  const needsFlacCopy = IS_ANDROID && !!filename && MAY_BE_ALAC.test(filename);
  return buildAuthenticatedUrl(
    getStagingStreamPath(jobId),
    needsFlacCopy ? { format: "flac" } : undefined,
  );
}

function pauseQueue(): void {
  if (isPlaybackActive()) void pause().catch(() => {});
}

function onStatus(current: Preview, status: AudioStatus): void {
  if (preview !== current) return;
  if (status.error) {
    stopReviewPreview(current.jobId);
    Burnt.toast({ title: "Couldn't play this download", preset: "error" });
    return;
  }
  if (status.didJustFinish) {
    stopReviewPreview(current.jobId);
    return;
  }
  if (status.playing) current.hasPlayed = true;
  const nextStatus = status.playing
    ? "playing"
    : current.wantsPlay && (!current.hasPlayed || status.isBuffering)
      ? "loading"
      : "paused";
  const progress =
    status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;
  if (nextStatus === current.status && progress === current.progress) return;
  current.status = nextStatus;
  current.progress = progress;
  notify();
}

function start(jobId: string, filename: string | null): void {
  stopReviewPreview();
  const url = previewUrl(jobId, filename);
  if (!url) return;
  pauseQueue();
  const player = createAudioPlayer({
    uri: url,
    headers: customHeadersFor(url),
  });
  const current: Preview = {
    jobId,
    player,
    status: "loading",
    progress: 0,
    hasPlayed: false,
    wantsPlay: true,
    unsubscribe: () => {},
  };
  const statusUpdates = player.addListener("playbackStatusUpdate", (status) =>
    onStatus(current, status),
  );
  const stopOnPlay = onPlaybackStateChange((state) => {
    if (state === "playing") stopReviewPreview(jobId);
  });
  current.unsubscribe = () => {
    statusUpdates.remove();
    stopOnPlay();
  };
  preview = current;
  notify();
  player.play();
}

/**
 * Play the download behind `jobId`, or pause or resume it if it's the one
 * previewing. A tap while it loads gives up on it.
 */
export function toggleReviewPreview(
  jobId: string,
  filename: string | null,
): void {
  const current = preview;
  if (current?.jobId !== jobId) {
    start(jobId, filename);
    return;
  }
  if (current.status === "loading") {
    stopReviewPreview(jobId);
    return;
  }
  current.wantsPlay = current.status !== "playing";
  if (current.wantsPlay) {
    pauseQueue();
    current.player.play();
  } else {
    current.player.pause();
  }
  current.status = current.wantsPlay ? "playing" : "paused";
  notify();
}

/** End the preview, or only the one for `jobId` when given. */
export function stopReviewPreview(jobId?: string): void {
  const current = preview;
  if (!current || (jobId !== undefined && current.jobId !== jobId)) return;
  preview = null;
  current.unsubscribe();
  current.player.remove();
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What the preview of `jobId` is doing. No re-render on progress. */
export function useReviewPreviewStatus(jobId: string): ReviewPreviewStatus {
  const get = () => (preview?.jobId === jobId ? preview.status : "idle");
  return useSyncExternalStore(subscribe, get, get);
}

/** How far through `jobId`'s preview, from 0 to 1. */
export function useReviewPreviewProgress(jobId: string): number {
  const get = () => (preview?.jobId === jobId ? preview.progress : 0);
  return useSyncExternalStore(subscribe, get, get);
}
