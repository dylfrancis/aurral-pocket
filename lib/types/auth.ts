import type { DateTimeFormat } from "@/lib/types/date-time";

export type User = {
  id: number;
  username: string;
  role: "admin" | "user";
  permissions: {
    addArtist?: boolean;
    addAlbum?: boolean;
    changeMonitoring?: boolean;
    deleteArtist?: boolean;
    deleteAlbum?: boolean;
    deleteTrack?: boolean;
    accessSettings?: boolean;
    accessPlaylists?: boolean;
  };
};

export type HealthLiveResponse = {
  status: string;
};

/**
 * Capability names from Aurral's app contract (`backend/config/apiContract.ts`).
 * Version 2 lists only capabilities added after it; everything version 1 named
 * is part of every version 2 server and has no name.
 * A server can list names pocket does not know yet, and the app ignores them.
 * scripts/check-api-contract.mjs reads this list and fails when Aurral adds or
 * drops a name, so a new capability gets adopted or added here on purpose.
 */
export type ServerFeature =
  | "libraryStatusFilter"
  | "albumEditions"
  | "activityCauses"
  | "librarySorts"
  | "queueCancelAll"
  | "queuePause"
  | "streamTranscoding"
  | "oidcAppRedirect"
  | "streamFlac"
  | "streamMp4"
  | "communityPlaylists"
  | "nativePlaylists"
  | "editorialCatalog"
  | "discoveryPosition"
  | "discoverSongRadio"
  | "songBridge"
  | "showLocation"
  // Reviewed, not adopted: pocket has no Friends, Blends, playlist
  // collaborator or device pairing screens, and no friends' Libraries.
  | "friends"
  | "playlistMembers"
  | "blends"
  | "localPeople"
  | "friendProfiles"
  | "profileListening"
  | "friendBlends"
  | "pairing"
  | "friendLibraries"
  // Reviewed, not adopted: pocket's artist page asks for mode=core, which still
  // lists every release, and Activity works out its own cancel, retry and review.
  | "artistReleaseArchive"
  | "artistArchivePageSize"
  | "activityActions"
  // Reviewed, not adopted: History retries one download at a time from its
  // actions sheet and has no Retry All.
  | "historyRetryAll"
  // Reviewed, not adopted: Activity reads GET /requests/page, and shows no
  // download percentage or way to stop a failed song's daily retries.
  | "activityPanel"
  | "activityQueue"
  | "activityProgress"
  | "trackRetries"
  // Reviewed, not adopted: pocket still checks accessPlaylists for flows,
  // addArtist for artist matches and addAlbum for album editions. Accounts
  // from before the split keep the same access until an admin changes it.
  | "userPermissions"
  // Reviewed, not adopted: pocket has no smart playlists, Smart Organize or
  // playlist descriptions, and doesn't show when a song joined a playlist.
  | "smartPlaylists"
  | "smartPlaylistValues"
  | "smartPlaylistFacets"
  | "smartOrganize"
  | "playlistDetails"
  | "playlistTrackAddedAt"
  // Reviewed, not adopted: pocket runs a plugin's actions and shows their
  // message, and shows its album groups, but none of its pages, sections,
  // links, settings or search results.
  | "pluginActionLinks"
  | "pluginPages"
  | "pluginPersonalSettings"
  | "pluginSections"
  | "pluginSearch"
  | "pluginPlayerControl"
  // Reviewed, not adopted: playback and discovery extras pocket doesn't offer.
  | "fullPreviews"
  | "trackDownloadPrepare"
  | "smartRepeat"
  | "queueResolution"
  | "tasteProfile"
  | "listenBrainzPicks"
  | "musicbrainzSearchFallback"
  | "artistAppearsOnTracks"
  | "trackUsage"
  // Reviewed, not adopted: offline saves fetch each song from its stream path,
  // which serves the same original file, and pocket has no album ZIP download.
  | "fileDownloads"
  // Reviewed, not adopted: server settings and supporter perks, which stay on
  // the web.
  | "managedSlskdApiKey"
  | "sharedHistoryServers"
  | "logTriageKeys"
  | "supporterKeys"
  | "supporterLogo"
  // Reviewed, not adopted: only Aurral Desktop uses these.
  | "desktopApp"
  | "desktopHubSignIn"
  | "desktopOidcSignIn";

/** The app contract a server implements, from `GET /health/bootstrap`. */
export type ApiContract = {
  /** Changes only on a breaking change to the contract. */
  version: number;
  features: ServerFeature[];
};

/** Body of `GET /health/bootstrap`, the app contract's public entry point. */
export type HealthResponse = {
  status: string;
  authRequired: boolean;
  onboardingRequired: boolean;
  timestamp: string;
  // Optional: present on Aurral 2.0.4 and 2.1.0, but treat it as absent-able so
  // an older or forked server without it degrades to "unknown" instead of "".
  appVersion?: string;
  // Optional: present on Aurral 2.2.0 and later. An older or forked server
  // omits both, which reads as "no OIDC" and leaves the password form alone.
  oidcEnabled?: boolean;
  oidcLogoutUrl?: string | null;
  // Optional: present on Aurral 2.3.0 and later. An older or forked server
  // omits it, which normalizes to "browser" — the device locale, which is what
  // pocket used before the server had this setting.
  dateTimeFormat?: DateTimeFormat;
  // Absent before Aurral 2.11.0, which reads as a server with no features.
  api?: ApiContract;
  // Absent without a live session.
  user?: User;
  /**
   * Names the server while it has an aurral.dev address, the same at every
   * address it answers on. Absent otherwise.
   */
  connectInstanceId?: string;
};

/** The keys pocket reads of `GET /connect`, which only an admin may read. */
export type ConnectStatus = {
  /** The server's own private IPv4 addresses, as `http://<ip>:<port>`. */
  lanHints: string[];
};

export type LoginRequest = {
  username: string;
  password: string;
};

export type LoginResponse = {
  token: string;
  expiresAt: number;
  user: User;
};

/** Body of `POST /api/auth/oidc/exchange`, stored like any other session. */
export type OidcSession = LoginResponse;

export type MeResponse = {
  user: User;
  /** Null for a request with no session behind it. */
  expiresAt: number | null;
};
