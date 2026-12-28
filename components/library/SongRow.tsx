import { QualityBadge } from "@/components/library/QualityBadge";
import { useMemo } from "react";
import { SongMarks, useSongMarks } from "@/components/library/SongMarks";
import { SongMediaRow } from "@/components/library/SongMediaRow";
import { albumTrackArtist } from "@/hooks/library/album-track-context";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import type { AlbumTrack } from "@/lib/types/library";

/** A track in a list of many albums, with its album's cover. */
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
    <SongMediaRow
      playerId={trackId}
      trailing={track.hasFile ? <QualityBadge track={track} /> : null}
      mbid={track.album?.mbid}
      coverUrl={track.album?.coverUrl}
      title={track.trackName}
      subtitle={albumTrackArtist(track)}
      subtitleLeading={hasMarks ? <SongMarks {...marks} /> : undefined}
      onPress={onPress}
      onOpenActions={onOpenActions}
      // A song with no file has nothing to queue.
      onQueue={track.streamPath ? onQueue : null}
    />
  );
}
