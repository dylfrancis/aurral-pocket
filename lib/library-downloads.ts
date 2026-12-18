import type {
  ActiveDownloadTrack,
  ActiveLibraryDownloads,
  ReleaseGroupTrack,
  TrackDownloadRequest,
} from "@/lib/api/library";
import { releaseYear } from "@/lib/date-time";
import type { FlowJob, PlaylistRecommendation } from "@/lib/types/flow";
import type { PreviewTrack, Track } from "@/lib/types/library";
import type { CatalogSong, EditorialTrack } from "@/lib/types/search";

/** Where a song a row offers to add is: on its way, or not asked for. */
export type SongDownloadState = "idle" | "sending" | "downloading";

/** What a row knows to tell its song among Aurral's downloads. */
export type SongIdentity = {
  trackMbid?: string | null;
  artistName: string;
  trackName: string;
};

/** Case and outer spaces never tell two names apart, as on the web. */
function nameKey(artistName: string, trackName: string): string {
  const artist = artistName.trim().toLocaleLowerCase();
  const track = trackName.trim().toLocaleLowerCase();
  return artist && track ? `${artist}\u0000${track}` : "";
}

/**
 * The key a song's request is sent under, so each row can tell its own
 * request from the others.
 */
export function songRequestKey(song: SongIdentity): string {
  return song.trackMbid
    ? `song:${song.trackMbid}`
    : `song:${nameKey(song.artistName, song.trackName)}`;
}

export type ActiveDownloadIndex = {
  albums: ReadonlySet<string>;
  trackMbids: ReadonlySet<string>;
  trackNames: ReadonlySet<string>;
};

export function indexActiveDownloads(
  active: ActiveLibraryDownloads | undefined,
): ActiveDownloadIndex {
  const trackMbids = new Set<string>();
  const trackNames = new Set<string>();
  for (const track of active?.tracks ?? []) {
    if (track.mbid) trackMbids.add(track.mbid);
    const key = nameKey(track.artistName ?? "", track.trackName ?? "");
    if (key) trackNames.add(key);
  }
  return { albums: new Set(active?.albums), trackMbids, trackNames };
}

/** By recording, else by artist and title, as the web matches. */
export function isSongDownloading(
  index: ActiveDownloadIndex,
  song: SongIdentity,
): boolean {
  if (song.trackMbid && index.trackMbids.has(song.trackMbid)) return true;
  const key = nameKey(song.artistName, song.trackName);
  return key !== "" && index.trackNames.has(key);
}

export function hasActiveDownloads(active: ActiveLibraryDownloads | undefined) {
  return (
    !!active &&
    (active.albums.length > 0 ||
      active.artists.length > 0 ||
      active.tracks.length > 0)
  );
}

/**
 * Downloads Aurral stopped listing, still shown on their way until `until`.
 * Aurral scans a finished file into the Library only after it marks the
 * download done, and one that failed looks the same until then.
 */
export type LandingDownloads = {
  albums: string[];
  tracks: ActiveDownloadTrack[];
  until: number;
};

/** What the downloads poll keeps: Aurral's list, and what just left it. */
export type ActiveDownloads = ActiveLibraryDownloads & {
  landing?: LandingDownloads[];
};

/**
 * Aurral's list with the downloads that just left it, for telling which songs
 * are on their way.
 */
export function onTheirWay(active: ActiveDownloads): ActiveLibraryDownloads {
  const landing = active.landing ?? [];
  if (landing.length === 0) return active;
  return {
    albums: [...active.albums, ...landing.flatMap(({ albums }) => albums)],
    artists: active.artists,
    tracks: [...active.tracks, ...landing.flatMap(({ tracks }) => tracks)],
  };
}

/**
 * The downloads listed before and gone now, finished or failed: a song by
 * neither its recording nor its artist and title, as Aurral can swap the
 * recording. Null when nothing left.
 */
export function goneDownloads(
  before: ActiveLibraryDownloads | undefined,
  after: ActiveLibraryDownloads,
): Omit<LandingDownloads, "until"> | null {
  if (!before) return null;
  const now = indexActiveDownloads(after);
  const albums = before.albums.filter((mbid) => !now.albums.has(mbid));
  const tracks = before.tracks.filter(
    (track) =>
      !isSongDownloading(now, {
        trackMbid: track.mbid,
        artistName: track.artistName,
        trackName: track.trackName,
      }),
  );
  return albums.length > 0 || tracks.length > 0 ? { albums, tracks } : null;
}

/**
 * Aurral's answer, with the songs noted in the cache while it was on its way:
 * the answer can predate their requests.
 */
export function withSongsNotedSince(
  answer: ActiveLibraryDownloads,
  before: ActiveLibraryDownloads | undefined,
  current: ActiveLibraryDownloads | undefined,
): ActiveLibraryDownloads {
  if (!current || current === before) return answer;
  const known = new Set(before?.tracks);
  const listed = indexActiveDownloads(answer);
  const noted = current.tracks.filter(
    (track) =>
      !known.has(track) &&
      !isSongDownloading(listed, {
        trackMbid: track.mbid,
        artistName: track.artistName,
        trackName: track.trackName,
      }),
  );
  return noted.length > 0
    ? { ...answer, tracks: [...answer.tracks, ...noted] }
    : answer;
}

const activeTrack = (song: TrackDownloadRequest): ActiveDownloadTrack => ({
  mbid: song.trackMbid ?? null,
  artistName: song.artistName,
  trackName: song.trackName,
});

/** Shows a song asked for as downloading before the next read lists it. */
export function withActiveSong(
  active: ActiveDownloads | undefined,
  song: TrackDownloadRequest,
): ActiveDownloads {
  const listed = active ?? { albums: [], artists: [], tracks: [] };
  if (isSongDownloading(indexActiveDownloads(listed), song)) return listed;
  return { ...listed, tracks: [...listed.tracks, activeTrack(song)] };
}

/**
 * Shows songs Aurral took without a download, ones the Library has or a file
 * it reused, as waiting to land: on their way until the reads that mark them
 * the Library's. A song already on its way isn't added again.
 */
export function withLandingSongs(
  active: ActiveDownloads | undefined,
  songs: readonly TrackDownloadRequest[],
  until: number,
): ActiveDownloads {
  const listed = active ?? { albums: [], artists: [], tracks: [] };
  const onTheWay = indexActiveDownloads(onTheirWay(listed));
  const tracks = songs
    .filter((song) => !isSongDownloading(onTheWay, song))
    .map(activeTrack);
  if (tracks.length === 0) return listed;
  return {
    ...listed,
    landing: [...(listed.landing ?? []), { albums: [], tracks, until }],
  };
}

/** The album a page lists tracks of, as a song request names it. */
export type RequestAlbum = {
  artistName: string;
  artistMbid?: string | null;
  albumTitle: string;
  /** The release group. */
  albumMbid?: string | null;
  releaseDate?: string | null;
};

/**
 * A track an album's edition lists, with its place on the album and the
 * release it's from, so a download looks for that edition.
 */
export function editionTrackRequest(
  track: ReleaseGroupTrack,
  album: RequestAlbum,
): TrackDownloadRequest {
  return {
    artistName: album.artistName,
    trackName: track.title,
    albumName: album.albumTitle || null,
    artistMbid: album.artistMbid || null,
    albumMbid: album.albumMbid || null,
    releaseMbid: track.releaseMbid || null,
    trackMbid: track.id || null,
    releaseYear: releaseYear(album.releaseDate),
    durationMs: track.length,
    trackNumber: track.trackNumber,
    discNumber: track.discNumber,
  };
}

/** A Library album's track with no file, which Aurral then monitors. */
export function libraryTrackRequest(
  track: Track,
  album: RequestAlbum,
): TrackDownloadRequest {
  return {
    artistName: track.artistName || album.artistName,
    trackName: track.trackName,
    albumName: album.albumTitle || null,
    artistMbid: album.artistMbid || null,
    albumMbid: album.albumMbid || null,
    trackMbid: track.mbid || null,
    releaseYear: releaseYear(album.releaseDate),
    trackNumber: track.trackNumber,
    discNumber: track.discNumber ?? null,
    libraryTrackId: track.id,
  };
}

export function catalogSongRequest(song: CatalogSong): TrackDownloadRequest {
  return {
    artistName: song.artistName,
    trackName: song.title,
    albumName: song.albumTitle,
    artistMbid: song.artistMbid,
    albumMbid: song.albumMbid,
    trackMbid: song.id,
  };
}

/** The release a flow or playlist picked comes along, so a download looks for it. */
export function jobLibraryRequest(job: FlowJob): TrackDownloadRequest {
  return {
    artistName: job.artistName,
    trackName: job.trackName,
    albumName: job.albumName,
    artistMbid: job.artistMbid,
    albumMbid: job.albumMbid,
    trackMbid: job.trackMbid,
    releaseMbid: job.releaseMbid,
    releaseYear: job.releaseYear,
    durationMs: job.durationMs,
    trackNumber: job.trackNumber,
    discNumber: job.discNumber,
    albumTrackCount: job.albumTrackCount,
    albumTrackTitles: job.albumTrackTitles,
  };
}

/** One of an artist's Top Tracks the Library doesn't have. */
export function previewTrackRequest(
  preview: PreviewTrack,
  artist: { name: string; mbid?: string | null },
): TrackDownloadRequest {
  return {
    artistName: artist.name,
    trackName: preview.title,
    albumName: preview.album,
    artistMbid: artist.mbid || null,
    albumMbid: preview.albumMbid ?? null,
    trackMbid: preview.trackMbid ?? null,
    durationMs: preview.duration_ms,
  };
}

/** A song suggested for a playlist, with the MusicBrainz ids it carries. */
export function recommendationRequest(
  track: PlaylistRecommendation,
): TrackDownloadRequest {
  return {
    artistName: track.artistName,
    trackName: track.trackName,
    albumName: track.albumName,
    artistMbid: track.artistMbid,
    albumMbid: track.albumMbid,
    trackMbid: track.trackMbid,
    durationMs: track.durationMs,
  };
}

/** A chart song, which carries names and no MusicBrainz ids. */
export function editorialTrackRequest(
  track: EditorialTrack & { durationMs?: number | null },
): TrackDownloadRequest {
  return {
    artistName: track.artistName,
    trackName: track.trackName,
    albumName: track.albumName,
    durationMs: track.durationMs ?? null,
  };
}
