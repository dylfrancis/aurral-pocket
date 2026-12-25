import type { ReactNode } from "react";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { MediaRow } from "@/components/ui/MediaRow";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";

/**
 * A song in a list of songs from many albums, with its album's cover. Its
 * title turns green while the player is on it. ⋯ and a long press both open
 * its actions.
 */
export function SongMediaRow({
  playerId,
  title,
  subtitle,
  subtitleLeading,
  mbid,
  coverUrl,
  image,
  trailing,
  dimmed,
  onPress,
  onOpenActions,
  onQueue,
}: {
  /** The id the player knows the song by. */
  playerId: string;
  title: string;
  subtitle: string;
  subtitleLeading?: ReactNode;
  mbid?: string | null;
  coverUrl?: string;
  /** Drawn in place of the cover. */
  image?: ReactNode;
  /** Before ⋯. */
  trailing?: ReactNode;
  /** Fades a song that can't play. */
  dimmed?: boolean;
  onPress: () => void;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: ((place: QueuePlace) => void) | null;
}) {
  const { isCurrent } = useTrackPlayback(playerId);
  return (
    <SwipeToQueue rowKey={playerId} onQueue={onQueue}>
      <MediaRow
        imageType="album"
        mbid={mbid}
        coverUrl={coverUrl}
        image={image}
        title={title}
        active={isCurrent}
        dimmed={dimmed}
        subtitle={subtitle}
        subtitleLeading={subtitleLeading}
        showChevron={false}
        trailing={
          <>
            {trailing}
            <TrackMenuButton trackName={title} onPress={onOpenActions} />
          </>
        }
        onPress={onPress}
        onLongPress={onOpenActions}
      />
    </SwipeToQueue>
  );
}
