import { useQuery } from "@tanstack/react-query";
import { CollectionArtwork } from "@/components/flow/CollectionArtwork";
import { PlaylistSourceMark } from "@/components/search/PlaylistSourceMark";
import { MediaRow } from "@/components/ui/MediaRow";
import { flowStatusQueryOptions } from "@/hooks/flow/use-flow-status";
import type { LibrarySearchPlaylist } from "@/lib/types/search";

const ARTWORK_SIZE = 56;

export function searchPlaylistHref(playlist: LibrarySearchPlaylist) {
  return playlist.sourceFlowId
    ? { pathname: "/flow/[id]" as const, params: { id: playlist.sourceFlowId } }
    : { pathname: "/playlist/[id]" as const, params: { id: playlist.id } };
}

/** A saved or imported copy says where it came from, as Library's cards do. */
function kindLabel(playlist: LibrarySearchPlaylist, sourceName: string | null) {
  if (playlist.sourceFlowId) return "Flow";
  const count = playlist.trackCount;
  return [
    "Playlist",
    count == null ? null : `${count} track${count === 1 ? "" : "s"}`,
    sourceName ? `from ${sourceName}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Which of the playlist's songs matched, as the web words it. */
function matchLabel(playlist: LibrarySearchPlaylist) {
  const match = playlist.trackMatch;
  if (!match) return undefined;
  const more = match.count - 1;
  return more > 0
    ? `Has ${match.title} and ${more} more`
    : `Has ${match.title}`;
}

export function SearchPlaylistRow({
  playlist,
  onPress,
}: {
  playlist: LibrarySearchPlaylist;
  onPress: () => void;
}) {
  const isFlow = !!playlist.sourceFlowId;
  const id = playlist.sourceFlowId ?? playlist.id;
  // Search sends no artwork revision or source. Each row reads them from the
  // cached status, and updates with it, without fetching it itself.
  const { data: flowStatus } = useQuery({
    ...flowStatusQueryOptions(),
    enabled: false,
    throwOnError: false,
  });
  const saved = isFlow
    ? undefined
    : flowStatus?.staticPlaylists.find((entry) => entry.id === id);
  const artworkRevision = (
    isFlow ? flowStatus?.flows.find((entry) => entry.id === id) : saved
  )?.artworkRevision;
  return (
    <MediaRow
      image={
        <CollectionArtwork
          collection={{
            id,
            name: playlist.name,
            artworkRevision,
            trackCount: playlist.trackCount ?? undefined,
          }}
          kind={isFlow ? "flow" : "playlist"}
          size={ARTWORK_SIZE}
          radius={6}
        />
      }
      title={playlist.name}
      subtitleLeading={
        <PlaylistSourceMark icon={isFlow ? "flow" : "playlist"} />
      }
      subtitle={kindLabel(playlist, saved?.sourceName ?? null)}
      detail={matchLabel(playlist)}
      onPress={onPress}
    />
  );
}
