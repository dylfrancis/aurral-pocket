import { useLibraryAlbum } from "@/hooks/library/use-library-albums";
import type { SongArtistLink, SongPageLinks } from "@/lib/song-links";

const sameName = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/**
 * The artist a song's Go to Artist opens. A Library song with no artist id,
 * as search sends for an untagged artist, takes its album's artist if it is
 * credited to that artist, as on the web: a compilation's song isn't.
 */
export function useSongArtistLink(links: SongPageLinks): SongArtistLink | null {
  const albumRef = links.artist ? null : (links.album?.ref ?? null);
  const { data: album } = useLibraryAlbum(albumRef ?? undefined);

  if (links.artist) return links.artist;
  if (!albumRef || !album?.artistId) return null;
  const credit = links.album?.artistName ?? "";
  if (credit.trim() && !sameName(credit, album.artistName)) return null;
  return { mbid: album.artistId, name: album.artistName };
}
