import type { LibraryQueueTrack } from "@/lib/types/library";
import type { EditorialTrack } from "@/lib/types/search";

/** In the order of Aurral's `FLOW_SOURCES` (upstream `lib/flows.ts`). */
export const MIX_SOURCES = [
  "discover",
  "mix",
  "trending",
  "focus",
  "newReleases",
  "favorites",
] as const;

export type MixSource = (typeof MIX_SOURCES)[number];

/** Each source's share of a flow, as Aurral sends it: percents totalling 100. */
export type MixPercent = Record<MixSource, number>;

/** How many tracks each source adds to a flow. Their total is its size. */
export type MixCounts = Record<MixSource, number>;

export type Flow = {
  id: string;
  name: string;
  ownerUserId: number | null;
  /** Status snapshot only. */
  ownerUsername?: string | null;
  enabled: boolean;
  size: number;
  mix: MixPercent;
  /** Shown as "Deeper Cuts": tracks ranked 10 to 25 instead of the top 10. */
  deepDive: boolean;
  /** Seeds Artists and Tags with the artists the user played most recently. */
  recentListening: boolean;
  /** Whether the flow's plays feed listening history and scrobbles. */
  recordHistory: boolean;
  /**
   * Aurral's "Show in Library": the flow's current songs join Library views,
   * and Pocket lists the flow with the playlists.
   */
  showInLibrary: boolean;
  /**
   * Inclusive release-year bounds for the tracks this flow picks. Each bound
   * is a 4-digit year, or null when that end of the range is open.
   */
  yearFrom: number | null;
  yearTo: number | null;
  /**
   * Every source keeps only artists that carry one of `tags` and none of
   * `excludeTags`. Artists and Tags also searches by `tags`.
   */
  tags: string[];
  excludeTags: string[];
  relatedArtists: string[];
  /**
   * When false, a run saves its picks as `saved` jobs until the user downloads
   * them. Runs also save them when the server has no download source.
   */
  autoDownload: boolean;
  scheduleDays: number[];
  scheduleTime: string;
  nextRunAt: number | null;
  /** Epoch milliseconds of the last refresh, null before the first. */
  lastRunAt: number | null;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Status snapshot only. See SharedPlaylist. */
  artworkRevision?: number;
};

/**
 * `available` is false while the server can't build the template, as with
 * Listening History before the user has listened to anything.
 */
export type FlowTemplate = {
  id: string;
  name: string;
  description: string;
  /** Server-relative, behind sign-in. */
  artworkUrl: string;
  available: boolean;
};

export type SharedPlaylistTrack = {
  artistName: string;
  trackName: string;
  albumName?: string | null;
  artistMbid?: string | null;
  albumMbid?: string | null;
  trackMbid?: string | null;
  releaseYear?: string | number | null;
  durationMs?: number | null;
  reason?: string | null;
};

/** A song Aurral suggests adding to a static playlist. */
export type PlaylistRecommendation = EditorialTrack & {
  durationMs: number | null;
  artistMbid: string | null;
  albumMbid: string | null;
  trackMbid: string | null;
  owned: LibraryQueueTrack | null;
};

export type PlaylistRecommendations = {
  /**
   * `playlist` when the songs come from the playlist's artists and artists
   * like them, `discover` for an empty playlist.
   */
  source: "playlist" | "discover";
  tracks: PlaylistRecommendation[];
};

export type PlaylistCoverStyle = "artist" | "simple";

/** A generated cover: an artist's photo or a plain one, on a template. */
export type PlaylistCoverPick = {
  style: PlaylistCoverStyle;
  artistKey: string | null;
  template: string;
};

/** A cover change waiting for Save. */
export type PlaylistCoverDraft =
  | { kind: "generated"; pick: PlaylistCoverPick }
  | { kind: "upload"; uri: string; mimeType: string }
  | { kind: "removed" };

/** Someone the owner added. They can add, remove and reorder songs. */
export type PlaylistMember = {
  id: number;
  username: string;
  handle: string | null;
};

/** Where an imported playlist came from, and how it keeps syncing. */
export type PlaylistImportSource = {
  provider: string;
  externalId: string | null;
  artworkUrl?: string;
  syncEnabled: boolean;
  /** 0 while sync is off. */
  syncIntervalHours: number;
  keepRemovedTracks: boolean;
  lastSyncError?: string;
};

export type SharedPlaylist = {
  id: string;
  name: string;
  ownerUserId: number | null;
  ownerUsername?: string | null;
  /** Present only once the playlist has collaborators. */
  members?: PlaylistMember[];
  sourceName: string | null;
  sourceFlowId: string | null;
  trackCount: number;
  tracks?: SharedPlaylistTrack[];
  recordHistory: boolean;
  showTrackAvailability: boolean;
  importSource: PlaylistImportSource | null;
  /** Epoch milliseconds. */
  createdAt: number;
  /**
   * Epoch milliseconds of the last change to its name, description or songs,
   * moves included. `createdAt` until then.
   */
  updatedAt: number;
  /**
   * Status snapshot only. Changes whenever the server writes new artwork, so
   * it versions the artwork URL. Unset until the playlist first has artwork.
   */
  artworkRevision?: number;
};

export type FlowJobStatus =
  | "pending"
  | "downloading"
  | "cancel_requested"
  | "cancelled"
  | "blocked"
  | "done"
  | "failed"
  | "saved";

export type FlowJob = {
  id: string;
  playlistType: string;
  artistName: string;
  trackName: string;
  albumName: string | null;
  artistMbid: string | null;
  albumMbid: string | null;
  trackMbid: string | null;
  /** Artwork uploaded for this track, as a server path. */
  artworkUrl?: string | null;
  status: FlowJobStatus;
  finalPath?: string | null;
  reason?: string | null;
  createdAt?: number;
  /**
   * The file's format family: "flac", "mp3" or "m4a". Empty until the server
   * has checked the download's quality.
   */
  qualityFormat?: string | null;
  qualityBitrateKbps?: number | null;
  /** The downloaded file's extension. */
  streamFormat?: string | null;
  /** The Library has this song, from this job's file or another. */
  libraryOwned: boolean;
  /**
   * The Library song this job's file is, and its album. Absent when the file
   * isn't in the Library.
   */
  libraryTrackId?: number | null;
  libraryAlbumId?: number | null;
  /**
   * The id the favorites API stars this song by: the Library song once the
   * Library has it, else the playlist's own song. Absent on a row the phone
   * shows before the server lists it.
   */
  favoriteId?: string;
  // The release the track was picked from. Sent back with Add to Library, so
  // a download searches for the same one.
  releaseMbid?: string | null;
  releaseYear?: string | number | null;
  durationMs?: number | null;
  trackNumber?: number | null;
  discNumber?: number | null;
  albumTrackCount?: number | null;
  albumTrackTitles?: string[] | null;
};

export type PlaylistStats = {
  total: number;
  pending: number;
  downloading: number;
  /** Absent on Aurral versions that predate the blocked-download review flow. */
  blocked?: number;
  done: number;
  failed: number;
};

export type StatusHintPhase =
  "idle" | "preparing" | "downloading" | "queued" | "completed";

export type StatusHint = {
  phase: StatusHintPhase;
  message: string;
};

/** The download the worker has in hand, when the user may see it. */
export type WorkerCurrentJob = {
  playlistType: string;
  artistName: string;
  trackName: string;
};

export type WorkerStatus = {
  running: boolean;
  processing: boolean;
  currentJob: WorkerCurrentJob | null;
  stats: PlaylistStats;
};

export type SlskdStatus = {
  configured: boolean;
  connected: boolean;
  downloadPath?: string | null;
  serverState?: string | null;
};

export type OperationQueueStatus = {
  processing: boolean;
  currentLabel: string | null;
};

export type FlowStatusSnapshot = {
  worker: WorkerStatus;
  slskd: SlskdStatus;
  stats: PlaylistStats;
  flowStats: Record<string, PlaylistStats>;
  staticStats: PlaylistStats;
  staticPlaylistStats: Record<string, PlaylistStats>;
  flows: Flow[];
  staticPlaylists: SharedPlaylist[];
  operationQueue: OperationQueueStatus;
  hint: StatusHint;
};

export type WorkerSettings = {
  concurrency: 1 | 2 | 3;
  /** Starts no queued download; running ones finish. */
  paused: boolean;
};

export type FlowFormValues = {
  name: string;
  counts: MixCounts;
  deepDive: boolean;
  recentListening: boolean;
  recordHistory: boolean;
  autoDownload: boolean;
  showInLibrary: boolean;
  yearFrom: number | null;
  yearTo: number | null;
  tags: string[];
  excludeTags: string[];
  relatedArtists: string[];
  scheduleDays: number[];
  scheduleTime: string;
};

/** The body Aurral takes to create or change a flow, as the web sends it. */
export type FlowPayload = Omit<FlowFormValues, "counts" | "showInLibrary"> & {
  size: number;
  mix: MixCounts;
  /** Taken only by a change, not by a create. */
  showInLibrary?: boolean;
};

/** One source can add up to this many tracks, as on the web. */
export const FLOW_SOURCE_MAX = 100;
/** The −/+ buttons move a source's count to the next multiple of this. */
export const FLOW_SOURCE_STEP = 5;

/**
 * Aurral rejects a year bound outside this range with a 400 error. Keep both
 * ends in step with normalizeYearBound on the server.
 */
export const FLOW_YEAR_MIN = 1000;
export const FLOW_YEAR_MAX = 9999;
