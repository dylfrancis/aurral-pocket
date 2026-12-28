import { useLibraryTracks } from "@/hooks/library/use-library-tracks";
import type { TrackFavorite } from "@/lib/api/library";
import { audioFormatLabel } from "@/lib/player/audio-format";
import { libraryIdsOf, type PlayerTrack } from "@/lib/player/track-item";
import type { Track } from "@/lib/types/library";

export type LibraryTrackDetails = {
  entry?: Track;
  favorite: TrackFavorite | null;
  bitrateKbps: number | null;
  /** As the player names it, such as "FLAC". */
  audioFormat: string | null;
};

/**
 * The playing track's favorite, bitrate and format, read from its album where
 * the track lacks them, as the web player does. A track's own format, such as
 * a conversion's, stays unless it names only an ambiguous container.
 */
export function useLibraryTrackDetails(
  track: PlayerTrack | null,
  includeEntry = false,
): LibraryTrackDetails {
  const known: LibraryTrackDetails = {
    favorite: track?.favorite ?? null,
    bitrateKbps: track?.bitrateKbps ?? null,
    audioFormat: track?.audioFormat ?? null,
  };
  const needsFormat = !known.audioFormat || known.audioFormat === "M4A";
  const needsAlbum =
    includeEntry ||
    !known.favorite ||
    known.bitrateKbps === null ||
    needsFormat;
  const ids = track && needsAlbum ? libraryIdsOf(track.streamPath) : null;
  const lookup = ids ?? (includeEntry ? track?.librarySong : null);
  const { data: albumTracks } = useLibraryTracks(lookup?.libraryAlbumId);
  const found = lookup
    ? albumTracks?.find((entry) => String(entry.id) === lookup.libraryTrackId)
    : undefined;
  // A playlist has its own favorite key and may play a different file.
  if (!ids) return { ...known, entry: found };
  if (!found) return known;
  return {
    entry: found,
    favorite: known.favorite ?? songFavorite(found),
    bitrateKbps: known.bitrateKbps ?? found.bitrateKbps ?? null,
    audioFormat: needsFormat
      ? (audioFormatLabel(found.quality, found.streamFormat) ??
        known.audioFormat)
      : known.audioFormat,
  };
}

export function songFavorite(entry: Track | undefined): TrackFavorite | null {
  return entry?.identityKey ? { kind: "song", key: entry.identityKey } : null;
}
