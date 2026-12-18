import { useMemo } from "react";
import { SongMarks, useSongMarks } from "@/components/library/SongMarks";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { MediaRow } from "@/components/ui/MediaRow";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { albumTrackArtist } from "@/hooks/library/album-track-context";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import type { AlbumTrack } from "@/lib/types/library";

/** A track in a list of many albums: its album's cover, artist and album. */
export function SongRow({
  track,
  onPress,
  onOpenActions,
  onQueue,
  markFavorite = true,
  markSaved = true,
}: {
  track: AlbumTrack;
  onPress: () => void;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
  /** Shows ♥ before the artist for a favorite. Off where all are. */
  markFavorite?: boolean;
  /** Shows ↓ before the artist once the track is on the phone. */
  markSaved?: boolean;
}) {
  const trackId = String(track.id);
  const { isCurrent } = useTrackPlayback(trackId);
  const song = useMemo(
    () =>
      markFavorite
        ? {
            favorite: track.identityKey
              ? { kind: "song" as const, key: track.identityKey }
              : null,
            libraryTrackId: trackId,
            favoriteInList: track.userFavorite,
          }
        : null,
    [markFavorite, track.identityKey, trackId, track.userFavorite],
  );
  const marks = useSongMarks(song, markSaved ? trackId : null);
  const hasMarks = marks.favorite || marks.saved;

  return (
    <SwipeToQueue
      rowKey={trackId}
      // A song with no file has nothing to queue.
      onQueue={track.streamPath ? onQueue : null}
    >
      <MediaRow
        imageType="album"
        mbid={track.album?.mbid}
        coverUrl={track.album?.coverUrl}
        title={track.trackName}
        active={isCurrent}
        subtitle={[albumTrackArtist(track), track.album?.albumName]
          .filter(Boolean)
          .join(" · ")}
        subtitleLeading={hasMarks ? <SongMarks {...marks} /> : undefined}
        showChevron={false}
        trailing={
          <TrackMenuButton
            trackName={track.trackName}
            onPress={onOpenActions}
          />
        }
        onPress={onPress}
        onLongPress={onOpenActions}
      />
    </SwipeToQueue>
  );
}
