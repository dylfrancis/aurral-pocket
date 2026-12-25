import { useCurrentTrack, usePlaybackState } from "@/lib/player/player";
import { isSongOf } from "@/lib/player/track-item";

/** Whether the player is on this track, and playing or loading it. */
export function useTrackPlayback(trackId: string) {
  const current = useCurrentTrack();
  const playbackState = usePlaybackState();
  const isCurrent = isSongOf(current, trackId);
  return {
    isCurrent,
    isPlaying: isCurrent && playbackState === "playing",
    isLoading: isCurrent && playbackState === "buffering",
  };
}
