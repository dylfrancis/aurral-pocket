import { EditorialArtwork } from "@/components/discover/EditorialArtwork";
import { PlaylistSourceMark } from "@/components/search/PlaylistSourceMark";
import { MediaRow } from "@/components/ui/MediaRow";
import { formatTrackCount } from "@/lib/discover/format";
import type { EditorialPlaylistSummary } from "@/lib/types/search";

const ARTWORK_SIZE = 56;

/** Names its source, so it doesn't read as one of your own playlists. */
export function SearchDiscoverPlaylistRow({
  playlist,
  onPress,
  onLongPress,
}: {
  playlist: EditorialPlaylistSummary;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const isDeezer = playlist.provider === "deezer";
  const source = isDeezer ? "Deezer" : "Made for You";
  const tracks = formatTrackCount(playlist.trackCount);
  return (
    <MediaRow
      image={
        <EditorialArtwork
          name={playlist.name}
          coverUrl={playlist.artworkUrl}
          size={ARTWORK_SIZE}
          radius={6}
        />
      }
      title={playlist.name}
      subtitleLeading={
        <PlaylistSourceMark icon={isDeezer ? "public" : "forYou"} />
      }
      subtitle={tracks ? `${source} · ${tracks}` : source}
      onPress={onPress}
      onLongPress={onLongPress}
    />
  );
}
