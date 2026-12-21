import { CoverArtImage } from "@/components/library/CoverArtImage";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { albumCoverHints } from "@/hooks/player/queue-covers";
import type { SavedTrack } from "@/lib/player/saved-queue";

/** MediaRow's album thumbnail. */
const SIZE = 56;

/**
 * A song's art as the player draws it: its server cover, then the image it
 * was saved with. A song saved with neither is looked up by album, with the
 * names the lookup needs.
 */
export function SavedSongArtwork({ track }: { track: SavedTrack }) {
  if (track.coverPath || track.artwork) {
    return (
      <PlayerArtwork
        url={track.artwork}
        coverPath={track.coverPath}
        size={SIZE}
        borderRadius={6}
      />
    );
  }
  return (
    <CoverArtImage
      type="album"
      mbid={track.albumMbid ?? ""}
      hints={albumCoverHints(track)}
      size={SIZE}
      borderRadius={6}
    />
  );
}
