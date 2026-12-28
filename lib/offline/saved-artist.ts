import type { TrackAudio } from "@/lib/player/audio-format";
import { isLibraryArtistId } from "@/lib/library-read";
import { savedAlbumContext } from "@/lib/offline/saved-album-context";
import type { SavedAlbum, SavedItem } from "@/lib/offline/saved-record";
import { toPlayableTrack } from "@/lib/player/saved-queue";
import {
  jobToPlayerTrack,
  libraryIdsOf,
  toPlayerTrack,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { SongArtistLink } from "@/lib/song-links";
import { sameName } from "@/lib/strings";

/**
 * What the phone has saved by one artist, from its own record, for the artist
 * page with no connection.
 */

export type SavedArtistSong = {
  /** The id the player and the file on the phone go by. */
  id: string;
  title: string;
  album: string | null;
  coverUrl: string | null;
  albumMbid: string | null;
  audio: TrackAudio;
  /** Called at the tap: the URL carries the session token. */
  toPlayerTrack: () => PlayerTrack | null;
};

export type SavedArtistMusic = {
  name: string;
  /** Newest release first. */
  albums: SavedAlbum[];
  /** Saved on their own or in a playlist, or on another artist's album. */
  songs: SavedArtistSong[];
  /** Every album's songs, then the rest, each once. */
  queue: SavedArtistSong[];
};

/** What tells two saves of a song apart from two songs. */
type SongIds = { libraryTrackId: string | null; trackMbid: string | null };
type FoundSong = SavedArtistSong & SongIds;
type Found = { album: SavedAlbum } | { song: FoundSong; from: SavedItem };

/** `savedIds` are the tracks with a file on the phone. */
export function savedMusicBy(
  artist: SongArtistLink,
  items: readonly SavedItem[],
  savedIds: ReadonlySet<string>,
): SavedArtistMusic {
  const albums: SavedAlbum[] = [];
  const songs: Record<SavedItem["kind"], FoundSong[]> = {
    song: [],
    playlist: [],
    album: [],
  };
  for (const found of findBy(artist, items, savedIds)) {
    if ("album" in found) albums.push(found.album);
    else songs[found.from.kind].push(found.song);
  }
  albums.sort((a, b) => releaseDateOf(b).localeCompare(releaseDateOf(a)));
  const listed = withoutRepeats([
    ...songs.song,
    ...songs.playlist,
    ...songs.album,
  ]);
  const albumSongs = albums.flatMap((album) =>
    album.tracks
      .filter((track) => savedIds.has(track.id))
      .map((track) => albumSong(track, album)),
  );
  return {
    name: artistNameIn(artist, items),
    albums,
    songs: listed,
    queue: withoutRepeats([...albumSongs, ...listed]),
  };
}

export function hasSavedMusicBy(
  artist: SongArtistLink,
  items: readonly SavedItem[],
  savedIds: ReadonlySet<string>,
): boolean {
  return !findBy(artist, items, savedIds).next().done;
}

/**
 * An album or song is the artist's by MBID or Library id, or by exact name
 * where the save has no id to go by.
 */
function* findBy(
  artist: SongArtistLink,
  items: readonly SavedItem[],
  savedIds: ReadonlySet<string>,
): Generator<Found, void> {
  const name = artistNameIn(artist, items);
  const isBy = (credit: string, mbid: string | null | undefined) =>
    mbid && !isLibraryArtistId(artist.mbid)
      ? mbid === artist.mbid
      : sameName(credit, name);

  for (const item of items) {
    if (item.kind === "song") {
      const { track } = item;
      if (!savedIds.has(item.id)) continue;
      // A Library song carries its album artist's MBID, which on a
      // compilation isn't the song's own.
      const ownMbid = libraryIdsOf(track.streamPath) ? null : track.artistMbid;
      if (track.artistMbid === artist.mbid || isBy(track.artist, ownMbid)) {
        yield { song: creditedTo(artist, loneSong(track)), from: item };
      }
    } else if (item.kind === "playlist") {
      const collection = { ...item.playlist, kind: "shared" as const };
      for (const job of item.jobs) {
        if (savedIds.has(job.id) && isBy(job.artistName, job.artistMbid)) {
          yield { song: playlistSong(job, collection), from: item };
        }
      }
    } else {
      const { route } = item;
      const tracks = item.tracks.filter((track) => savedIds.has(track.id));
      const id = albumArtistId(item, artist);
      if (id ? id === artist.mbid : sameName(route.artistName, name)) {
        if (tracks.length > 0) yield { album: item };
        continue;
      }
      for (const track of tracks) {
        const credit = track.artistName ?? "";
        // Credited to the album's artist, it's by whoever that is, who can
        // share this artist's name.
        if (sameName(credit, name) && !sameName(credit, route.artistName)) {
          yield {
            song: creditedTo(artist, albumSong(track, item)),
            from: item,
          };
        }
      }
    }
  }
}

/**
 * A Library song plays with its album artist's MBID, so a compilation's would
 * open Various Artists from the player.
 */
function creditedTo(artist: SongArtistLink, song: FoundSong): FoundSong {
  const artistMbid = isLibraryArtistId(artist.mbid) ? null : artist.mbid;
  return {
    ...song,
    toPlayerTrack: () => {
      const track = song.toPlayerTrack();
      return track && libraryIdsOf(track.streamPath)
        ? { ...track, artistMbid }
        : track;
    },
  };
}

/** The album artist's id of the kind `artist` goes by, if it was saved. */
function albumArtistId({ route }: SavedAlbum, artist: SongArtistLink): string {
  return isLibraryArtistId(artist.mbid) ? route.artistId : route.artistMbid;
}

/**
 * The name on the artist's saved albums, before the link's, which can be a
 * song's credit. A credit such as "Queen & David Bowie" only adds to the
 * artist's own name, so the shortest one is taken.
 */
function artistNameIn(
  artist: SongArtistLink,
  items: readonly SavedItem[],
): string {
  let shortest = "";
  for (const item of items) {
    if (item.kind !== "album") continue;
    if (albumArtistId(item, artist) !== artist.mbid) continue;
    const name = item.route.artistName.trim();
    if (name && (!shortest || name.length < shortest.length)) shortest = name;
  }
  return shortest || artist.name;
}

const releaseDateOf = (save: SavedAlbum) => save.album?.releaseDate ?? "";

type SongSave = Extract<SavedItem, { kind: "song" }>["track"];
type PlaylistSave = Extract<SavedItem, { kind: "playlist" }>;

function loneSong(track: SongSave): FoundSong {
  return {
    id: track.id,
    title: track.title,
    album: track.album || null,
    coverUrl: track.coverPath || track.artwork,
    albumMbid: track.albumMbid ?? null,
    libraryTrackId:
      (track.librarySong ?? libraryIdsOf(track.streamPath))?.libraryTrackId ??
      null,
    trackMbid: track.trackMbid ?? null,
    audio: track,
    toPlayerTrack: () => toPlayableTrack(track),
  };
}

function playlistSong(
  job: PlaylistSave["jobs"][number],
  collection: Parameters<typeof jobToPlayerTrack>[1],
): FoundSong {
  return {
    id: job.id,
    title: job.trackName,
    album: job.albumName,
    coverUrl: job.artworkUrl ?? null,
    albumMbid: job.albumMbid,
    libraryTrackId: job.libraryTrackId ? String(job.libraryTrackId) : null,
    trackMbid: job.trackMbid,
    audio: {
      quality: job.qualityFormat,
      streamFormat: job.streamFormat,
      bitrateKbps: job.qualityBitrateKbps,
    },
    toPlayerTrack: () => jobToPlayerTrack(job, collection),
  };
}

function albumSong(
  track: SavedAlbum["tracks"][number],
  album: SavedAlbum,
): FoundSong {
  return {
    id: track.id,
    title: track.trackName,
    album: album.route.title,
    coverUrl: album.route.coverUrl || null,
    albumMbid: album.route.albumMbid || null,
    libraryTrackId: track.id,
    trackMbid: track.mbid || null,
    audio: track,
    toPlayerTrack: () => toPlayerTrack(track, savedAlbumContext(album)),
  };
}

/**
 * Keeps the first of each song. Two Library songs are two songs, even of one
 * recording. A playlist's song outside the Library is told by its recording.
 */
function withoutRepeats(songs: FoundSong[]): FoundSong[] {
  const ids = new Set<string>();
  const recordings = new Set<string>();
  return songs.filter(({ id, libraryTrackId, trackMbid }) => {
    const key = libraryTrackId ? `library:${libraryTrackId}` : `file:${id}`;
    const isRepeat =
      ids.has(key) ||
      (!libraryTrackId && !!trackMbid && recordings.has(trackMbid));
    ids.add(key);
    if (trackMbid) recordings.add(trackMbid);
    return !isRepeat;
  });
}
