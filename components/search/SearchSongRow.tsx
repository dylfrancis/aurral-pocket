import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { MediaRow } from "@/components/ui/MediaRow";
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
    <SwipeToQueue
      rowKey={track.id}
      onQueue={track.streamPath ? onQueue : undefined}
    >
      <MediaRow
        imageType="album"
        mbid={track.albumMbid}
        coverUrl={track.coverUrl ?? undefined}
        title={track.title}
        subtitle={[track.artistName, track.albumTitle]
          .filter(Boolean)
          .join(" · ")}
        showChevron={false}
        trailing={
          <TrackMenuButton trackName={track.title} onPress={onOpenActions} />
        }
        onPress={onPress}
        onLongPress={onOpenActions}
      />
    </SwipeToQueue>
  );
}
