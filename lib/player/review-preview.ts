import * as Burnt from "burnt";
import { IS_ANDROID } from "@/constants/platform";
import { buildAuthenticatedUrl } from "@/lib/api/client";
import { getStagingStreamPath } from "@/lib/api/flow";
import {
  clipInPlaceOfQueue,
  onPlaybackFailed,
  pause,
  playInPlaceOfQueue,
  resume,
  returnToQueue,
  useCurrentTrack,
  usePlaybackState,
  useProgress,
} from "@/lib/player/player";
import { queueEntryId } from "@/lib/player/track-item";

/**
 * Plays a download awaiting review through the player, in the queue's place,
 * so the mini player and the lock screen show it. The queue comes back paused
 * where it was once the preview ends, is approved or denied, or is skipped.
 */

export type ReviewPreviewStatus = "idle" | "loading" | "playing" | "paused";

/** A download awaiting review, as the player shows it. */
export type ReviewPreview = {
  jobId: string;
  /** The staged file's name, which hints at its format. */
  filename: string | null;
  title: string;
  artist: string;
  album: string;
  artwork: string | null;
};

const CLIP_PREFIX = "review-";

function clipIdOf(jobId: string): string {
  return `${CLIP_PREFIX}${jobId}`;
}

/** Android has no ALAC decoder, so it asks for Aurral's FLAC copy of an .m4a. */
const MAY_BE_ALAC = /\.(m4a|mp4)$/i;

function previewUrl(jobId: string, filename: string | null): string | null {
  const needsFlacCopy = IS_ANDROID && !!filename && MAY_BE_ALAC.test(filename);
  return buildAuthenticatedUrl(
    getStagingStreamPath(jobId),
    needsFlacCopy ? { format: "flac" } : undefined,
  );
}

let hearingFailures = false;

function hearFailures(): void {
  if (hearingFailures) return;
  hearingFailures = true;
  onPlaybackFailed(() => {
    if (!clipInPlaceOfQueue()?.startsWith(CLIP_PREFIX)) return;
    Burnt.toast({ title: "Couldn't play this download", preset: "error" });
  });
}

function start(preview: ReviewPreview): void {
  const url = previewUrl(preview.jobId, preview.filename);
  if (!url) return;
  hearFailures();
  void playInPlaceOfQueue({
    id: clipIdOf(preview.jobId),
    title: preview.title,
    artist: preview.artist,
    album: preview.album,
    duration: 0,
    url,
    artwork: preview.artwork,
  }).catch(() => {});
}

/**
 * Play `preview`'s download, or pause or resume it if it's the one playing.
 * A tap while it loads gives up on it.
 */
export function toggleReviewPreview(
  preview: ReviewPreview,
  status: ReviewPreviewStatus,
): void {
  if (status === "playing") void pause().catch(() => {});
  else if (status === "paused") void resume().catch(() => {});
  else if (status === "loading") stopReviewPreview(preview.jobId);
  else start(preview);
}

/** End `jobId`'s preview, giving the queue back. */
export function stopReviewPreview(jobId: string): void {
  void returnToQueue(clipIdOf(jobId)).catch(() => {});
}

export function useReviewPreviewStatus(jobId: string): ReviewPreviewStatus {
  const current = useCurrentTrack();
  const state = usePlaybackState();
  if (!current || queueEntryId(current) !== clipIdOf(jobId)) {
    return "idle";
  }
  if (state === "playing") return "playing";
  if (state === "paused") return "paused";
  // Buffering, or shown before the engine has taken it up.
  return "loading";
}

/** How far through the preview playing, from 0 to 1. */
export function useReviewPreviewProgress(): number {
  const { position, duration } = useProgress();
  return duration > 0 ? Math.min(1, position / duration) : 0;
}
