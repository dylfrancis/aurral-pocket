import { useMemo } from "react";
import { SongMarks, useSongMarks } from "@/components/library/SongMarks";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { MediaRow } from "@/components/ui/MediaRow";
import { albumTrackArtist } from "@/hooks/library/album-track-context";
import type { AlbumTrack } from "@/lib/types/library";

/** A track in a list of many albums: its album's cover, artist and album. */
export function SongRow({
  track,
  onPress,
  onOpenActions,
  markFavorite = true,
  markSaved = true,
}: {
  track: AlbumTrack;
  onPress: () => void;
  onOpenActions: () => void;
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
    <MediaRow
      imageType="album"
      mbid={track.album?.mbid}
      coverUrl={track.album?.coverUrl}
      title={track.trackName}
      subtitle={[albumTrackArtist(track), track.album?.albumName]
        .filter(Boolean)
        .join(" · ")}
      subtitleLeading={hasMarks ? <SongMarks {...marks} /> : undefined}
      showChevron={false}
      trailing={
        <TrackMenuButton trackName={track.trackName} onPress={onOpenActions} />
      }
      onPress={onPress}
      onLongPress={onOpenActions}
    />
  );
}
