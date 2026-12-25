import type { LibraryQueueTrack } from "@/lib/types/library";
import type {
  ArtistMonitoring,
  MonitoringPlan,
  MonitoringRules,
} from "@/lib/types/monitoring";

/**
 * An artist from `GET /search` or `GET /search/unified`. `id` is its MBID,
 * which every action on a result uses. Screens mark Library artists with
 * useLibraryLookup, since `GET /search` always sends `inLibrary: false`.
 */
export type SearchArtist = {
  id: string;
  name: string;
  /** MusicBrainz's note that tells same-named artists apart, such as "US grunge band". */
  disambiguation?: string | null;
};

export type SearchArtistsResponse = {
  artists: SearchArtist[];
};

/** Body of `GET /search?scope=artist`, as far as pocket reads it. */
export type SearchArtistsWire = {
  count: number;
  offset: number;
  items: SearchArtist[];
};

/**
 * An artist from `GET /search/library`. `id` is its MBID, or its Library id
 * when it has none.
 */
export type LibrarySearchArtist = {
  id: string;
  libraryId: string;
  hasMbid: boolean;
  name: string;
  /** Server-relative: the artist's Library artwork. */
  image: string | null;
};

/** An album from `GET /search/library`. Only albums with a file come back. */
export type LibrarySearchAlbum = {
  /** Release-group MBID. */
  id: string | null;
  libraryId: string;
  title: string;
  artistName: string;
  artistMbid: string | null;
  releaseDate: string | null;
  /** Server-relative: the album's cover. */
  coverUrl: string | null;
};

/**
 * A track from `GET /search/library`. Only tracks Aurral can read a file for
 * come back, and `streamPath` plays that file.
 */
export type LibrarySearchTrack = {
  /** The Library track id, the same id an album's track list carries. */
  id: string;
  title: string;
  /** The album's artist, which may differ from the credit on the song. */
  artistName: string;
  albumTitle: string | null;
  /** Release-group MBID. */
  albumMbid: string | null;
  libraryAlbumId: string | null;
  /** Recording MBID. */
  trackMbid: string | null;
  artistMbid: string | null;
  releaseYear: string | null;
  durationMs: number | null;
  streamPath: string | null;
  /** Server-relative: the album's cover. */
  coverUrl: string | null;
};

/**
 * One of the user's own flows or static playlists from `GET /search/library`,
 * matched by its name or by a song in it. Flows need `accessFlows`, and
 * playlists `accessPlaylists`.
 */
export type LibrarySearchPlaylist = {
  id: string;
  name: string;
  /** Null for a flow. */
  trackCount: number | null;
  /** Set for a flow, which opens by this id. */
  sourceFlowId: string | null;
  /** Set when the name didn't match but some of the playlist's songs did. */
  trackMatch: { title: string; count: number } | null;
};

/** Body of `GET /search/library`, as far as pocket reads it. */
export type LibrarySearchResponse = {
  query: string;
  artists: LibrarySearchArtist[];
  albums: LibrarySearchAlbum[];
  tracks: LibrarySearchTrack[];
  playlists: LibrarySearchPlaylist[];
};

/**
 * Body of `GET /search/link`: what a streaming-service link names. Each MBID
 * is null when Aurral could not match the name to MusicBrainz, which happens
 * for most songs credited to more than one artist.
 */
export type StreamingLink = {
  kind: "track" | "album" | "artist" | null;
  artist: { name: string | null; mbid: string | null };
  /** Release-group MBID. */
  album: { title: string; mbid: string | null } | null;
  /** Recording MBID. */
  track: { title: string | null; mbid: string | null } | null;
  source: string;
};

export type AlbumStatus =
  | "available"
  | "inLibrary"
  | "searching"
  | "downloading"
  | "processing"
  | "missing";

/**
 * A release group from `GET /search?scope=album`. Its `inLibrary` and `status`
 * never reflect the Library, so screens ask the album lookup.
 */
export type SearchAlbum = {
  type: "album";
  /** Release-group MBID. */
  id: string;
  title: string;
  artistName: string;
  artistMbid: string | null;
  releaseDate: string | null;
  primaryType: string | null;
  secondaryTypes: string[];
  coverUrl: string | null;
};

/** A catalog song from `GET /search/unified`, which plays as a clip. */
export type CatalogSong = {
  /** Recording MBID. */
  id: string;
  title: string;
  artistName: string;
  albumTitle: string | null;
  /** Release-group MBID. */
  albumMbid: string | null;
  artistMbid: string | null;
  /** The album's cover, an absolute URL. */
  coverUrl: string | null;
  durationMs: number | null;
  inLibrary: boolean;
};

/** Body of `GET /search/unified`, as far as pocket reads it. */
export type CatalogSearchWire = {
  /** "unavailable" when the metadata server didn't answer. */
  status: "ok" | "unavailable";
  artists: SearchArtist[];
  albums: (Omit<SearchAlbum, "id" | "type"> & { id: string | null })[];
  tracks: (Omit<
    CatalogSong,
    "albumMbid" | "artistMbid" | "coverUrl" | "durationMs"
  > & {
    albumMbid?: string | null;
    artistMbid?: string | null;
    coverUrl?: string | null;
    durationMs?: number | null;
  })[];
};

/** Catalog artists, albums and songs for a search, best match first. */
export type CatalogSearchResponse = {
  status: "ok" | "unavailable";
  artists: SearchArtist[];
  albums: SearchAlbum[];
  songs: CatalogSong[];
};

export type SimilarArtist = {
  id: string;
  name: string;
  image: string | null;
  match: number;
};

export type SimilarArtistsResponse = {
  artists: SimilarArtist[];
};

export type TagSuggestionsResponse = {
  tags: string[];
};

export type TagArtist = {
  id: string;
  name: string;
  sortName: string;
  type: string;
  tags: string[];
  image: string | null;
};

export type TagSearchScope = "all" | "recommended";

export type TagArtistsResponse = {
  recommendations: TagArtist[];
  tag: string;
  total: number;
  offset: number;
};

/** What adding an artist sends unless the listener picks otherwise. */
export const DEFAULT_ARTIST_MONITORING: ArtistMonitoring = {
  monitored: true,
  useDefault: true,
};

export type AddArtistRequest = {
  foreignArtistId: string;
  artistName: string;
  monitoring: ArtistMonitoring;
};

export type AddArtistResponse = {
  queued: boolean;
  artistName: string;
  artist?: {
    id: string;
    mbid: string;
    artistName: string;
    monitored: boolean;
    statistics: {
      albumCount: number;
      trackCount: number;
      sizeOnDisk: number;
    };
    /** Set when the artist was added monitored: the rules in force and what they queued. */
    rules?: MonitoringRules | null;
    monitoring?: MonitoringPlan;
  };
};

export type DiscoveryArtist = {
  id: string;
  name: string;
  type?: string;
  image?: string | null;
  imageUrl?: string | null;
  tags?: string[];
  /** The artist's tags that match the listener's top genres. */
  matchedTags: string[];
  sourceArtist: string | null;
  sourceArtists: string[];
  sourceType?: string;
  /** The seed artists that led to this one. */
  supportingSeeds: { artistName?: string }[];
  discoveryTier: string | null;
  /** 1 for a seed's direct neighbour, 2 or more for a neighbour's neighbour. */
  discoveryDepth: number;
  firstDiscoveredAt: string | null;
  score?: number;
};

export type BasedOnArtist = {
  name: string;
  id?: string;
  source?: string;
};

/** Where a Browse playlist comes from. Its id is only unique within one. */
export type BrowseProvider = "deezer" | "mix" | "discovery" | "community";

export type EditorialPlaylistSummary = {
  provider: BrowseProvider;
  id: string;
  name: string;
  description: string | null;
  trackCount: number;
  artworkUrl: string | null;
  curator: string | null;
};

export type EditorialGroup = "genre" | "mood" | "decade";

export type EditorialCategory = {
  /** Such as `genre-0` or `mood-chill`. */
  id: string;
  name: string;
  group: EditorialGroup;
  playlists: EditorialPlaylistSummary[];
};

/**
 * `featured` loads only the first genre's category; with no scope the server
 * loads all of them.
 */
export type EditorialShelfScope = "featured";

export type EditorialShelfResponse = {
  forYou: EditorialPlaylistSummary[];
  categories: EditorialCategory[];
};

/**
 * Aurral's own playlists for the user. `mixes` stays empty until the user has
 * plays; their covers are server-relative.
 */
export type MadeForYouResponse = {
  discovery: EditorialPlaylistSummary[];
  mixes: EditorialPlaylistSummary[];
  /** Aurral has analyzed enough Library songs to bridge two of them. */
  canBridge: boolean;
};

export type EditorialTrack = {
  artistName: string;
  trackName: string;
  albumName: string | null;
  /** Server-relative. Null when Aurral knows of no clip for the song. */
  preview_url: string | null;
  durationMs?: number | null;
  /** Only on songs Aurral picked from MusicBrainz, not on Deezer's. */
  trackMbid?: string | null;
  artistMbid?: string | null;
  albumMbid?: string | null;
  artworkUrl: string | null;
  deezerAlbumId: string | null;
  /** Browse playlist and chart songs only. Set when the Library has the song. */
  owned?: LibraryQueueTrack | null;
};

export type EditorialPlaylist = {
  provider: BrowseProvider;
  id: string;
  name: string;
  description: string | null;
  curator: string | null;
  artworkUrl: string | null;
  tracks: EditorialTrack[];
  libraryPlaylistId: string | null;
};

export type EditorialLibraryAddResponse =
  | { playlistId: string; name: string; alreadyAdded: true }
  | {
      playlistId: string;
      name: string;
      alreadyAdded: false;
      tracksQueued: number;
    };

export type EditorialLinks = {
  artistMbid: string | null;
  albumMbid: string | null;
};

/**
 * Places moved since the previous day, positive for up. Null until Aurral has
 * saved two days of the chart.
 */
export type TrendingMovement = number | "new" | null;

export type TrendingSong = EditorialTrack & {
  key: string;
  position: number;
  durationMs: number | null;
  largeArtworkUrl: string | null;
};

export type TrendingChartSong = TrendingSong & {
  movement: TrendingMovement;
};

export type TrendingSpotlight = {
  daysAtTop: number;
  /** Oldest first, one per day for the last 14 days. Null on a day off the chart. */
  ranks: (number | null)[];
};

export type TrendingSongsChart = {
  /** A Deezer playlist id, which the Browse playlist save route takes. */
  playlistId: string;
  playlistName: string;
  libraryPlaylistId: string | null;
  items: TrendingChartSong[];
  spotlight: TrendingSpotlight | null;
};

export type TrendingAlbum = {
  key: string;
  position: number;
  name: string;
  artistName: string;
  artworkUrl: string | null;
  releaseDate: string | null;
  genre: string | null;
};

export type TrendingArtist = {
  key: string;
  position: number;
  name: string;
  imageUrl: string | null;
  mbid: string | null;
  fans: number | null;
};

export type TrendingGenreShare = {
  total: number;
  other: number;
  genres: { name: string; count: number }[];
};

export type TrendingGenre = {
  id: number;
  name: string;
  covers: string[];
  artists: string[];
};

/** Each chart is null, or `genres` empty, until Aurral has loaded it. */
export type TrendingChartsResponse = {
  region: string | null;
  updatedAt: number | null;
  songs: TrendingSongsChart | null;
  albums: TrendingAlbum[] | null;
  genreShare: TrendingGenreShare | null;
  artists: TrendingArtist[] | null;
  genres: TrendingGenre[];
};

export type TrendingGenreChart = {
  id: number;
  name: string;
  region: string;
  updatedAt: number;
  items: TrendingSong[];
};

export type DiscoveryResponse = {
  recommendations: DiscoveryArtist[];
  globalTop: DiscoveryArtist[];
  basedOn: BasedOnArtist[];
  topTags: string[];
  topGenres: string[];
  lastUpdated: string | null;
  configured: boolean;
};

export type RecentReleaseAlbum = {
  id: string;
  releaseGroupMbid: string;
  albumName: string;
  title?: string;
  artistName: string;
  /** A Library artist id, or the artist's MBID for a recommended artist's release. */
  artistId?: string;
  artistMbid: string | null;
  releaseDate: string | null;
  /** A server artwork path, or ListenBrainz's cover; null when none is known. */
  coverUrl: string | null;
  albumType: string | null;
  secondaryTypes: string[];
};

export type RecentReleasesResponse = RecentReleaseAlbum[];

export type ReleaseWindow = "released" | "upcoming";

export type ReleaseFeedResponse = {
  releases: RecentReleaseAlbum[];
  hasMore: boolean;
};

export type NearbyShowSource = "library" | "recommended" | "trending";

/**
 * A nearby show, as `/discover/nearby-shows` returns it.
 *
 * One show is one Ticketmaster event, and an event can bill several of the
 * user's artists. `sourceTypes` says why each of them matched.
 */
export type ConcertEvent = {
  id: string;
  artistNames: string[];
  sourceTypes: NearbyShowSource[];
  eventName?: string | null;
  image?: string | null;
  url?: string | null;
  date?: string | null;
  time?: string | null;
  dateTime?: string | null;
  venueName?: string | null;
  city?: string | null;
  region?: string | null;
  distance?: number | null;
};

export type NearbyShowsLocation = {
  /** How the location was chosen: Aurral's guess from the IP address, or a ZIP. */
  source: "ip" | "zip";
  /** False when the server couldn't place the ZIP or postal code it was sent. */
  resolved: boolean;
  label?: string | null;
  postalCode?: string | null;
  city?: string | null;
  region?: string | null;
  regionCode?: string | null;
  countryCode?: string | null;
};

export type NearbyShowsResponse = {
  configured: boolean;
  location: NearbyShowsLocation | null;
  shows: ConcertEvent[];
};
