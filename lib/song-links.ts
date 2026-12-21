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

/** What a song's pages are read from, which a queued track and a job both have. */
export type LinkedSong = Pick<
  PlayerTrack,
  "album" | "artist" | "albumMbid" | "artistMbid" | "coverPath" | "albumRef"
>;

/**
 * A song's album and artist pages, from the song and the context it plays in.
 * A playlist's or chart's context names no album or artist, so only a song's
 * own album fills in what the song lacks, as a catalog song's does. Without a
 * context, only the song's own ids count.
 */
export function songPageLinks(
  item: LinkedSong | null,
  album: PlayerAlbumContext | null,
): SongPageLinks {
  const albumRef = item?.albumRef || album?.albumRef || null;
  const albumMbid = item?.albumMbid || album?.albumMbid || null;
  const artistMbid = item?.artistMbid || album?.artistMbid || null;
  const artistRef = artistMbid || album?.artistId || null;
  const artistName = (item ? item.artist : album?.artistName) ?? "";
  return {
    album:
      albumRef || albumMbid
        ? {
            ref: albumRef,
            mbid: albumMbid,
            // A collection's context carries the collection's name.
            title: (item ? item.album : album?.albumTitle) ?? "",
            artistName,
            artistMbid,
            coverUrl: item?.coverPath ?? album?.coverPath ?? null,
          }
        : null,
    artist: artistRef ? { mbid: artistRef, name: artistName } : null,
  };
}

/**
 * A playlist or flow track's pages, which its job names whether or not it
 * can play yet. The same as the track's once it plays.
 */
export function jobPageLinks(job: FlowJob): SongPageLinks {
  return songPageLinks(
    {
      album: job.albumName ?? "",
      artist: job.artistName,
      albumMbid: job.albumMbid,
      artistMbid: job.artistMbid,
      coverPath: job.artworkUrl ?? null,
    },
    null,
  );
}
