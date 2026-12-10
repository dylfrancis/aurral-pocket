import { useSyncExternalStore } from "react";
import { TrackPlayer, useNowPlaying } from "react-native-nitro-player";
// Internal to the engine; player.ts says why the facade reaches into it.
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";
import { IS_ANDROID } from "@/constants/platform";
import {
  entryIdOf,
  player,
  type PlaybackProgress,
  type PlaybackState,
  type RepeatMode,
  type TrackProgress,
} from "@/lib/player/player-state";
import type { SavedQueue } from "@/lib/player/saved-queue";
import type { PlayerAlbumContext, PlayerTrack } from "@/lib/player/track-item";

/**
 * What the player facade reports, for the hooks and listeners that follow it.
 * The facade publishes here; nothing here changes playback.
 */

export type Listener<T> = (value: T) => void;

/**
 * The facade's engine events, wired at the first subscription. The facade
 * hands them over as it loads, so the app imports all of this through
 * player.ts.
 */
let wireEngineEvents = (): void => {};

export function wireEngineOnSubscribe(wire: () => void): void {
  wireEngineEvents = wire;
}

export const trackStartedListeners = new Set<Listener<PlayerTrack>>();
export const progressListeners = new Set<Listener<PlaybackProgress>>();
export const playbackStateChangeListeners = new Set<Listener<PlaybackState>>();
export const playbackFailedListeners = new Set<() => void>();
/** A track moved past, or paused on, because its conversion never came. */
export type ConversionFailure = { track: PlayerTrack; paused: boolean };
export const conversionFailedListeners = new Set<Listener<ConversionFailure>>();

/** A save of the queue, for keeping the server's copy in step. */
export type QueueSaved = {
  queue: SavedQueue;
  /** Playing or buffering when it was saved. */
  playing: boolean;
  /**
   * The queue as a restore or another device left it, which the listener
   * hasn't touched here yet.
   */
  baseline: boolean;
};

export const queueSavedListeners = new Set<Listener<QueueSaved>>();

/** Hear every save of the queue. Returns unsubscribe. */
export function onQueueSaved(listener: Listener<QueueSaved>): () => void {
  wireEngineEvents();
  queueSavedListeners.add(listener);
  return function unsubscribe(): void {
    queueSavedListeners.delete(listener);
  };
}

/**
 * Hear about every time a track starts, whether the player moved onto it or a
 * repeat looped it. Returns unsubscribe.
 */
export function onTrackStarted(listener: Listener<PlayerTrack>): () => void {
  wireEngineEvents();
  trackStartedListeners.add(listener);
  return function unsubscribe(): void {
    trackStartedListeners.delete(listener);
  };
}

/** Hear how far the current track has played. Returns unsubscribe. */
export function onProgress(listener: Listener<PlaybackProgress>): () => void {
  wireEngineEvents();
  progressListeners.add(listener);
  return function unsubscribe(): void {
    progressListeners.delete(listener);
  };
}

/** Hear what playback is doing each time the engine reports it. Returns unsubscribe. */
export function onPlaybackStateChange(
  listener: Listener<PlaybackState>,
): () => void {
  wireEngineEvents();
  playbackStateChangeListeners.add(listener);
  return function unsubscribe(): void {
    playbackStateChangeListeners.delete(listener);
  };
}

/** Hear about the engine giving up on a stream. Returns unsubscribe. */
export function onPlaybackFailed(listener: () => void): () => void {
  wireEngineEvents();
  playbackFailedListeners.add(listener);
  return function unsubscribe(): void {
    playbackFailedListeners.delete(listener);
  };
}

/**
 * Hear about a track skipped because Aurral couldn't convert it to the
 * profile's format. Returns unsubscribe.
 */
export function onConversionFailed(
  listener: Listener<ConversionFailure>,
): () => void {
  conversionFailedListeners.add(listener);
  return function unsubscribe(): void {
    conversionFailedListeners.delete(listener);
  };
}

export const castFailedListeners = new Set<Listener<string>>();

/** Hear the name of a Cast device that never started playing. Returns unsubscribe. */
export function onCastFailed(listener: Listener<string>): () => void {
  wireEngineEvents();
  castFailedListeners.add(listener);
  return function unsubscribe(): void {
    castFailedListeners.delete(listener);
  };
}

/** Shuffle and repeat together, for the controls that toggle them. */
export type PlayerModes = { shuffle: boolean; repeat: RepeatMode };

/** The queue in play order, with the id of the track the player is on. */
export type QueueSnapshot = {
  items: PlayerTrack[];
  /** The current entry's queueEntryId, which tells copies of a song apart. */
  currentId: string | null;
  /** The album the queue came from. Null for a single clip. */
  album: PlayerAlbumContext | null;
};

// Wake-up calls for the player hooks. They carry no payload — each hook
// re-reads its snapshot below, and useSyncExternalStore drops the render
// when the snapshot did not change.
const displayedTrackListeners = new Set<() => void>();
const playbackStateListeners = new Set<() => void>();
const queueChangedListeners = new Set<() => void>();
const modesChangedListeners = new Set<() => void>();
const progressTickListeners = new Set<() => void>();
const castListeners = new Set<() => void>();

let queueSnapshot: QueueSnapshot = {
  items: [],
  currentId: null,
  album: null,
};
let modesSnapshot: PlayerModes = { shuffle: false, repeat: "off" };
let castDeviceName: string | null = null;

export function setProgress(position: number, duration: number): void {
  player.progressSnapshot = { position, duration };
  progressTickListeners.forEach((listener) => listener());
}

export function publishDisplayedTrack(): void {
  displayedTrackListeners.forEach((listener) => listener());
}

export function publishPlaybackState(): void {
  playbackStateListeners.forEach((listener) => listener());
}

export function publishQueue(): void {
  queueSnapshot = {
    items: player.queueOrder,
    currentId: entryIdOf(player.displayedTrack),
    album: player.queueAlbumContext,
  };
  queueChangedListeners.forEach((listener) => listener());
}

export function publishModes(): void {
  modesSnapshot = { shuffle: player.shuffleOn, repeat: player.repeatMode };
  modesChangedListeners.forEach((listener) => listener());
}

export function publishCastDevice(name: string | null): void {
  castDeviceName = name;
  castListeners.forEach((listener) => listener());
}

/** The Cast device playing. Null while the phone plays. */
export function castDevice(): string | null {
  return castDeviceName;
}

export function hasQueue(): boolean {
  return queueSnapshot.items.length > 0;
}

export type PlayerStatus = {
  /** The id of the queued item that is loaded, or null when nothing is. */
  currentId: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  /**
   * Paused mid-item, so resume continues it. A finished item is not paused —
   * it sits stopped at its end, and resuming there produces silence. Reload
   * instead when every flag is false.
   */
  isPaused: boolean;
  /** How far through the item, from 0 to 1. Zero while the length is unknown. */
  progress: number;
};

export function usePlayerStatus(): PlayerStatus {
  const state = useNowPlaying();
  return {
    currentId: state.currentTrack?.id ?? null,
    isPlaying: state.currentState === "playing",
    isBuffering: state.currentState === "buffering",
    isPaused: state.currentState === "paused",
    progress:
      state.totalDuration > 0 ? state.currentPosition / state.totalDuration : 0,
  };
}

/*
 * The hooks below each subscribe to one kind of change. usePlayerStatus
 * re-renders its consumer on every progress tick; these do not. The player
 * bar and transport controls read track, state, queue, and modes, so a tick
 * only reaches the components that display progress.
 */

export function makeSubscribe(listeners: Set<() => void>) {
  return function subscribe(onStoreChange: () => void): () => void {
    wireEngineEvents();
    listeners.add(onStoreChange);
    return function unsubscribe(): void {
      listeners.delete(onStoreChange);
    };
  };
}

const subscribeDisplayedTrack = makeSubscribe(displayedTrackListeners);
const subscribePlaybackState = makeSubscribe(playbackStateListeners);
const subscribeProgressTicks = makeSubscribe(progressTickListeners);
const subscribeQueueChanged = makeSubscribe(queueChangedListeners);
const subscribeModesChanged = makeSubscribe(modesChangedListeners);
const subscribeCast = makeSubscribe(castListeners);

const getDisplayedTrack = () => player.displayedTrack;
const getPlaybackState = () => player.playbackState;
const getProgressSnapshot = () => player.progressSnapshot;
const getQueueSnapshot = () => queueSnapshot;
const getHasQueue = () => hasQueue();
const getModesSnapshot = () => modesSnapshot;

/** The track the player is on. It stays visible after the queue runs out. */
export function useCurrentTrack(): PlayerTrack | null {
  return useSyncExternalStore(
    subscribeDisplayedTrack,
    getDisplayedTrack,
    getDisplayedTrack,
  );
}

/** What playback is doing. No re-render on progress ticks. */
export function usePlaybackState(): PlaybackState {
  return useSyncExternalStore(
    subscribePlaybackState,
    getPlaybackState,
    getPlaybackState,
  );
}

/** Position and duration, updated once a second. For progress displays only. */
export function useProgress(): TrackProgress {
  return useSyncExternalStore(
    subscribeProgressTicks,
    getProgressSnapshot,
    getProgressSnapshot,
  );
}

/** The queue in play order, with the id of the track the player is on. */
export function useQueue(): QueueSnapshot {
  return useSyncExternalStore(
    subscribeQueueChanged,
    getQueueSnapshot,
    getQueueSnapshot,
  );
}

/** True while anything is queued. Drives the player bar's visibility. */
export function useHasQueue(): boolean {
  return useSyncExternalStore(subscribeQueueChanged, getHasQueue, getHasQueue);
}

/** Shuffle and repeat, for the controls that toggle them. */
export function usePlayerModes(): PlayerModes {
  return useSyncExternalStore(
    subscribeModesChanged,
    getModesSnapshot,
    getModesSnapshot,
  );
}

/** Null while the phone plays. */
export function useCastDeviceName(): string | null {
  return useSyncExternalStore(subscribeCast, castDevice, castDevice);
}

/**
 * True while the phone is connected to Android Auto, which plays the audio
 * whatever the phone's own route says. Always false on iOS, where CarPlay is
 * an audio route of its own.
 */
export function useAndroidAutoConnected(): boolean {
  return useSyncExternalStore(
    subscribeAndroidAuto,
    getAndroidAutoConnected,
    getAndroidAutoConnected,
  );
}

function subscribeAndroidAuto(onChange: () => void): () => void {
  if (!IS_ANDROID) return () => {};
  return callbackManager.subscribeToAndroidAutoConnection(onChange);
}

function getAndroidAutoConnected(): boolean {
  return IS_ANDROID && TrackPlayer.isAndroidAutoConnected();
}
