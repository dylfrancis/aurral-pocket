import type { PlayerAlbumContext, PlayerTrack } from "@/lib/player/track-item";
import type { FlowJob } from "@/lib/types/flow";

/**
 * The album a song's Go to Album opens: the Library album by its page `ref`,
 * or else the release group, which the album lookup turns into the Library
 * album or the release page.
 */
export type SongAlbumLink = {
  ref: string | null;
  mbid: string | null;
  title: string;
  artistName: string;
  artistMbid: string | null;
  coverUrl: string | null;
};

/** `mbid` is the artist's MBID, or its Library id when it has none. */
export type SongArtistLink = { mbid: string; name: string };

export type SongPageLinks = {
  album: SongAlbumLink | null;
  artist: SongArtistLink | null;
};

/**
 * A song's album and artist pages, from the song and the context it plays in.
 * A playlist's or chart's context names no album or artist, so only a song's
 * own album fills in what the song lacks, as a catalog song's does.
 */
export function songPageLinks(
  item: PlayerTrack | null,
  album: PlayerAlbumContext,
): SongPageLinks {
  const albumRef = item?.albumRef || album.albumRef || null;
  const albumMbid = item?.albumMbid || album.albumMbid || null;
  const artistMbid = item?.artistMbid || album.artistMbid || null;
  const artistRef = artistMbid || album.artistId || null;
  const artistName = item ? item.artist : album.artistName;
  return {
    album:
      albumRef || albumMbid
        ? {
            ref: albumRef,
            mbid: albumMbid,
            // A collection's context carries the collection's name.
            title: item ? item.album : album.albumTitle,
            artistName,
            artistMbid,
            coverUrl: item?.coverPath ?? album.coverPath,
          }
        : null,
    artist: artistRef ? { mbid: artistRef, name: artistName } : null,
  };
}

/**
 * A playlist or flow track's pages, which its job names whether or not it
 * can play yet.
 */
export function jobPageLinks(job: FlowJob): SongPageLinks {
  return {
    album: job.albumMbid
      ? {
          ref: null,
          mbid: job.albumMbid,
          title: job.albumName ?? "",
          artistName: job.artistName,
          artistMbid: job.artistMbid,
          coverUrl: null,
        }
      : null,
    artist: job.artistMbid
      ? { mbid: job.artistMbid, name: job.artistName }
      : null,
  };
}
