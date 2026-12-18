import { SongMediaRow } from "@/components/library/SongMediaRow";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import type { LibrarySearchTrack } from "@/lib/types/search";

/** A Library song. ⋯ and a long press both open its actions. */
export function SearchSongRow({
  track,
  onPress,
  onOpenActions,
  onQueue,
}: {
  track: LibrarySearchTrack;
  onPress: () => void;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
}) {
  return (
    <SongMediaRow
      playerId={track.id}
      mbid={track.albumMbid}
      coverUrl={track.coverUrl ?? undefined}
      title={track.title}
      subtitle={[track.artistName, track.albumTitle]
        .filter(Boolean)
        .join(" · ")}
      onPress={onPress}
      onOpenActions={onOpenActions}
      onQueue={track.streamPath ? onQueue : undefined}
    />
  );
}
