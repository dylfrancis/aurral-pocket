/*
 * Aurral's remote playback between the account's open players, on the socket's
 * `player-connect` channel. The shapes follow Aurral's lib/playerConnect.ts,
 * which the server checks every message against: a message that doesn't fit
 * is dropped without an answer.
 */

/** The protocol version `player_hello` names. Aurral ignores any other. */
export const PLAYER_CONNECT_VERSION = 1;
export const PLAYER_CONNECT_CHANNEL = "player-connect";
/** The most tracks a queue, a state or a command may carry. */
export const MAX_CONNECT_QUEUE_ENTRIES = 1000;
/** Aurral drops a socket message longer than this, in bytes. */
export const MAX_CONNECT_MESSAGE_BYTES = 128 * 1024;

export type ConnectDeviceKind = "desktop" | "mobile" | "web";
export type ConnectRepeatMode = "off" | "all" | "one";

/** Where a queue or a track came from, as the web player shows it. */
export type ConnectQueueSource = {
  type: string;
  id: string | number;
  label?: string;
  href?: string;
  seed?: Record<string, unknown>;
  libraryQueue?: Record<string, unknown>;
};

/**
 * A queued track. `src` and `artwork` are the server's own paths, without the
 * session token: each player adds its own.
 */
export type ConnectTrack = {
  entryId: string;
  id: string;
  title: string;
  artist: string;
  album: string;
  src: string;
  artwork: string | null;
  artworkSource?: string | null;
  streamFormat?: string | null;
  durationMs?: number | null;
  isPreview?: boolean;
  recordHistory?: boolean;
  artistMbid?: string | null;
  albumMbid?: string | null;
  trackMbid?: string | null;
  libraryTrackId?: string | number | null;
  libraryAlbumId?: string | number | null;
  libraryArtistId?: string | number | null;
  /** The favorites API's id, such as "song:<identity key>". */
  favoriteId?: string | null;
  queueSource?: ConnectQueueSource | null;
};

/** A queue moving from one player to another. Positions are in seconds. */
export type ConnectTransferPayload = {
  queue: ConnectTrack[];
  /** Indexes into `queue`, in the order they play. */
  playbackOrder: number[];
  /** An index into `playbackOrder`. */
  currentIndex: number;
  position: number;
  isShuffleEnabled: boolean;
  repeatMode: ConnectRepeatMode;
  source: ConnectQueueSource | null;
  /** Plays on arrival, rather than waiting paused. */
  autoplay: boolean;
};

/** One of the account's open players, as the roster lists it. */
export type ConnectDeviceSummary = {
  clientId: string;
  /** Lasts across the player's reconnects, unlike `clientId`. */
  writerId: string;
  name: string;
  kind: ConnectDeviceKind;
  canSetVolume: boolean;
  outputLabel: string | null;
  hasQueue: boolean;
  isPlaying: boolean;
  trackTitle: string | null;
  trackArtist: string | null;
};

/**
 * What a player is doing. The queue comes only when it changed, as a window
 * of the whole that starts at `windowStart`; `currentIndex` counts within the
 * window. Positions and durations are in seconds.
 */
export type ConnectPlayerState = {
  revision: number;
  queueIncluded: boolean;
  windowStart?: number;
  queue?: ConnectTrack[];
  playbackOrder?: number[];
  currentIndex: number;
  currentTrack: ConnectTrack | null;
  source?: ConnectQueueSource | null;
  isPlaying: boolean;
  isStarting: boolean;
  isLoading: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  canSetVolume: boolean;
  isShuffleEnabled: boolean;
  repeatMode: ConnectRepeatMode;
  autoplayEnabled?: boolean;
  outputLabel: string | null;
  playbackError: string | null;
  updatedAt: number;
};

/**
 * What one player asks another to do. `revision` is the queue revision the
 * asker saw; the player turns the command down once its queue has moved on.
 * `playbackIndex` counts in the whole queue, not the window.
 */
export type ConnectCommand =
  | { type: "toggle_play_pause" }
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "seek"; position: number }
  | { type: "set_volume"; volume: number }
  | { type: "set_muted"; muted: boolean }
  | { type: "toggle_mute" }
  | { type: "set_shuffle"; enabled: boolean }
  | { type: "toggle_shuffle" }
  | { type: "toggle_repeat" }
  | { type: "set_autoplay"; enabled: boolean }
  | { type: "skip_to"; playbackIndex: number; revision?: number }
  | { type: "remove_entry"; entryId: string; revision?: number }
  | { type: "reorder_upcoming"; entryIds: string[]; revision?: number }
  | { type: "clear_queue"; revision?: number }
  | { type: "clear_upcoming"; revision?: number }
  | { type: "undo_clear"; undoToken: string; expectedRevision?: number }
  | {
      type: "play_queue";
      tracks: ConnectTrack[];
      startTrackId?: string | number | null;
      source?: ConnectQueueSource | null;
      shuffle?: boolean;
    }
  | {
      type: "queue_next";
      tracks: ConnectTrack[];
      source?: ConnectQueueSource | null;
    }
  | {
      type: "add_to_queue";
      tracks: ConnectTrack[];
      source?: ConnectQueueSource | null;
    }
  | {
      type: "start_radio";
      seed: Record<string, unknown>;
      label: string;
      first?: ConnectTrack | null;
    }
  | {
      type: "start_library_queue";
      spec: Record<string, unknown>;
      label: string;
      shuffle?: boolean;
      first?: ConnectTrack | null;
      initialTracks?: ConnectTrack[];
      startTrackId?: string | number | null;
    }
  | { type: "transfer_in"; snapshot: ConnectTransferPayload }
  | { type: "export_snapshot" };

export type ConnectCommandType = ConnectCommand["type"];

export type ConnectCommandOutcome = {
  ok: boolean;
  result?: unknown;
  error?: string;
  /** A browser that wouldn't start audio without a tap. */
  autoplayBlocked?: boolean;
  revision?: number;
  undoToken?: string;
  snapshot?: ConnectTransferPayload;
};

/** What a player sends on the channel. */
export type PlayerConnectClientMessage =
  | {
      type: "player_hello";
      version: number;
      writerId: string;
      name: string;
      kind: ConnectDeviceKind;
      canSetVolume: boolean;
      outputLabel: string | null;
    }
  | { type: "player_state"; state: ConnectPlayerState }
  | { type: "player_attach"; targetClientId: string | null }
  | {
      type: "player_command";
      requestId: string;
      targetClientId: string;
      command: ConnectCommand;
    }
  | ({
      type: "player_command_result";
      requestId: string;
      toClientId: string;
    } & ConnectCommandOutcome);

/** What Aurral sends a player on the channel. */
export type PlayerConnectChannelMessages =
  | {
      type: "player_roster";
      /** This player's own id. */
      selfClientId: string;
      devices: ConnectDeviceSummary[];
    }
  | { type: "player_state"; fromClientId: string; state: ConnectPlayerState }
  | { type: "player_state_request"; reason: "attach" }
  | {
      type: "player_command";
      requestId: string;
      fromClientId: string;
      command: ConnectCommand;
    }
  | ({
      type: "player_command_result";
      requestId: string;
      fromClientId: string;
    } & ConnectCommandOutcome)
  | {
      type: "player_detached";
      targetClientId: string;
      reason: "offline" | "rejected";
    };
