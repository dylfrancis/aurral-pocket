import { useSyncExternalStore } from "react";
import { TrackPlayer, useNowPlaying } from "react-native-nitro-player";
// Internal to the engine; player.ts says why the facade reaches into it.
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";
import { IS_ANDROID } from "@/constants/platform";
import { createListeners, type Listeners } from "@/lib/listeners";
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

export const trackStartedListeners = createListeners<[PlayerTrack]>();
export const progressListeners = createListeners<[PlaybackProgress]>();
export const playbackStateChangeListeners = createListeners<[PlaybackState]>();
export const playbackFailedListeners = createListeners();
/** A track moved past, or paused on, because its conversion never came. */
export type ConversionFailure = { track: PlayerTrack; paused: boolean };
export const conversionFailedListeners = createListeners<[ConversionFailure]>();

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

export const queueSavedListeners = createListeners<[QueueSaved]>();

/** Hear every save of the queue. Returns unsubscribe. */
export function onQueueSaved(listener: Listener<QueueSaved>): () => void {
  wireEngineEvents();
  return queueSavedListeners.add(listener);
}

/**
 * Hear about every time a track starts, whether the player moved onto it or a
 * repeat looped it. Returns unsubscribe.
 */
export function onTrackStarted(listener: Listener<PlayerTrack>): () => void {
  wireEngineEvents();
  return trackStartedListeners.add(listener);
}

/** Hear how far the current track has played. Returns unsubscribe. */
export function onProgress(listener: Listener<PlaybackProgress>): () => void {
  wireEngineEvents();
  return progressListeners.add(listener);
}

/** Hear what playback is doing each time the engine reports it. Returns unsubscribe. */
export function onPlaybackStateChange(
  listener: Listener<PlaybackState>,
): () => void {
  wireEngineEvents();
  return playbackStateChangeListeners.add(listener);
}

/** Hear about the engine giving up on a stream. Returns unsubscribe. */
export function onPlaybackFailed(listener: () => void): () => void {
  wireEngineEvents();
  return playbackFailedListeners.add(listener);
}

/**
 * Hear about a track skipped because Aurral couldn't convert it to the
 * profile's format. Returns unsubscribe.
 */
export function onConversionFailed(
  listener: Listener<ConversionFailure>,
): () => void {
  return conversionFailedListeners.add(listener);
}

export const castFailedListeners = createListeners<[string]>();

/** Hear the name of a Cast device that never started playing. Returns unsubscribe. */
export function onCastFailed(listener: Listener<string>): () => void {
  wireEngineEvents();
  return castFailedListeners.add(listener);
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
const displayedTrackListeners = createListeners();
const playbackStateListeners = createListeners();
const queueChangedListeners = createListeners();
const modesChangedListeners = createListeners();
const progressTickListeners = createListeners();
const castListeners = createListeners();

let queueSnapshot: QueueSnapshot = {
  items: [],
  currentId: null,
  album: null,
};
let modesSnapshot: PlayerModes = { shuffle: false, repeat: "off" };
let castDeviceName: string | null = null;

export function setProgress(position: number, duration: number): void {
  player.progressSnapshot = { position, duration };
  progressTickListeners.emit();
}

export function publishDisplayedTrack(): void {
  displayedTrackListeners.emit();
}

export function publishPlaybackState(): void {
  playbackStateListeners.emit();
}

export function publishQueue(): void {
  queueSnapshot = {
    items: player.queueOrder,
    currentId: entryIdOf(player.displayedTrack),
    album: player.queueAlbumContext,
  };
  queueChangedListeners.emit();
}

export function publishModes(): void {
  modesSnapshot = { shuffle: player.shuffleOn, repeat: player.repeatMode };
  modesChangedListeners.emit();
}

export function publishCastDevice(name: string | null): void {
  castDeviceName = name;
  castListeners.emit();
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

export function makeSubscribe(listeners: Listeners) {
  return function subscribe(onStoreChange: () => void): () => void {
    wireEngineEvents();
    return listeners.add(onStoreChange);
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
