import { useCallback } from "react";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { notifyError } from "@/lib/feedback";
import { isOffline } from "@/lib/offline/network";
import { playAlbumFromTrack } from "@/lib/player/player";
import type { PlayerAlbumContext } from "@/lib/player/track-item";
import type { Track } from "@/lib/types/library";

/**
 * Start Library playback, and say what happened when it does not play. Both
 * failures would otherwise look like a silent tap: Aurral has no readable
 * file, or the engine rejected the track. `play` resolves false when the
 * tapped track can't play now.
 */
export async function playOrExplain(play: () => Promise<boolean>) {
  try {
    if (await play()) return;
    if (isOffline()) {
      toastNotSaved();
      return;
    }
    notifyError(
      "Cannot play this track",
      "Aurral has no file it can read for this track. Check that its music folder is mounted.",
    );
  } catch (error) {
    notifyError("Playback failed", error);
  }
}

/** Play a library track, queueing the rest of its album behind it. */
export function usePlayTrack() {
  return useCallback(
    (tracks: Track[], track: Track, album: PlayerAlbumContext) =>
      playOrExplain(() => playAlbumFromTrack(tracks, track, album)),
    [],
  );
}
