import * as player from "@/lib/player/player";
import { isSongOf } from "@/lib/player/track-item";

function useTrackPlaybackSelector(trackId: string) {
  const status = player.useTrackPlaybackStatus(trackId);
  return {
    isCurrent: status !== 0,
    isPlaying: status === 2,
    isLoading: status === 3,
  };
}

function useTrackPlaybackFallback(trackId: string) {
  const current = player.useCurrentTrack();
  const playbackState = player.usePlaybackState();
  const isCurrent = isSongOf(current, trackId);
  return {
    isCurrent,
    isPlaying: isCurrent && playbackState === "playing",
    isLoading: isCurrent && playbackState === "buffering",
  };
}

/** Whether the player is on this track, and playing or loading it. */
export const useTrackPlayback =
  typeof player.useTrackPlaybackStatus === "function"
    ? useTrackPlaybackSelector
    : useTrackPlaybackFallback;
