import { useCurrentTrack, usePlaybackState } from "@/lib/player/player";
import { libraryIdsOf } from "@/lib/player/track-item";

/**
 * Whether the player is on this track, and playing it. The engine addresses
 * tracks by string id, so `trackId` matches how the queue identifies them.
 * A playlist song plays under its job's id, so a Library row for the same
 * song matches by the Library id the playlist gives it.
 */
export function useTrackPlayback(trackId: string) {
  const current = useCurrentTrack();
  const playbackState = usePlaybackState();
  const isCurrent =
    current !== null &&
    (current.id === trackId ||
      (libraryIdsOf(current.streamPath) ?? current.librarySong)
        ?.libraryTrackId === trackId);
  return { isCurrent, isPlaying: isCurrent && playbackState === "playing" };
}
