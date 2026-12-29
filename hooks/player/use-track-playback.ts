import { usePlaybackStateOf } from "@/lib/player/player";

/** Whether the player is on this track, and playing or loading it. */
export function useTrackPlayback(trackId: string) {
  const state = usePlaybackStateOf(trackId);
  return {
    isCurrent: state !== null,
    isPlaying: state === "playing",
    isLoading: state === "buffering",
  };
}
