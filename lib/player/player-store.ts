import { useSyncExternalStore } from "react";
import { TrackPlayer } from "react-native-nitro-player";
// Internal to the engine; player.ts says why the facade reaches into it.
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";
import { IS_ANDROID } from "@/constants/platform";
import { createListeners, type Listeners } from "@/lib/listeners";
import {
  currentPosition,
  entryIdOf,
  player,
  type PlaybackProgress,
  type PlaybackState,
  type RepeatMode,
  type TrackProgress,
} from "@/lib/player/player-state";
import type { SavedQueue } from "@/lib/player/saved-queue";
import {
  isSongOf,
  queueEntryId,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { ConnectDeviceKind } from "@/lib/types/player-connect";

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
/** The listener paused the phone's player from the app's own controls. */
export const listenerPauseListeners = createListeners();
/** A track moved past, or paused on, because its conversion never came. */
export type ConversionFailure = { track: PlayerTrack; paused: boolean };
export const conversionFailedListeners = createListeners<[ConversionFailure]>();
/** A preview moved past, or paused on, because Aurral has nothing to play. */
export type PreviewMissing = { track: PlayerTrack; paused: boolean };
export const previewMissingListeners = createListeners<[PreviewMissing]>();
/** The preview the player is on has its source, by queue entry. */
export const previewLoadingListeners = createListeners<[entryId: string]>();
/** A track passed over, or paused on, because its file is gone. */
export type MissingFile = { track: PlayerTrack; paused: boolean };
export const missingFileListeners = createListeners<[MissingFile]>();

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

/** Hear about a preview the player found nothing to play for. Returns unsubscribe. */
export function onPreviewMissing(
  listener: Listener<PreviewMissing>,
): () => void {
  return previewMissingListeners.add(listener);
}

/**
 * Hear each time the player is given a preview's stream or clip to play, for
 * the watch on whether it's heard. Returns unsubscribe.
 */
export function onPreviewLoading(listener: Listener<string>): () => void {
  wireEngineEvents();
  return previewLoadingListeners.add(listener);
}

/**
 * Hear the listener pause the phone's player from the app's own controls,
 * which the engine reports the same as a stream that stops. Returns
 * unsubscribe.
 */
export function onListenerPause(listener: () => void): () => void {
  return listenerPauseListeners.add(listener);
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

/**
 * Hear about a track passed over, offline or with no other source, because
 * its saved or fetched file went missing. Once per loss. Returns unsubscribe.
 */
export function onMissingFile(listener: Listener<MissingFile>): () => void {
  return missingFileListeners.add(listener);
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
const controlledListeners = createListeners();
const displayedTrackHereListeners = createListeners();
const playbackStateHereListeners = createListeners();
/** Any change to the phone's own player, for the account's other players. */
const hereListeners = createListeners();

let queueSnapshot: QueueSnapshot = {
  items: [],
  currentId: null,
  album: null,
};
let modesSnapshot: PlayerModes = { shuffle: false, repeat: "off" };
let castDeviceName: string | null = null;
/**
 * Goes up each time the queue or its current entry changes, so a command
 * from another player made against an older queue can be turned down.
 */
let queueRevision = 0;

export function setProgress(position: number, duration: number): void {
  player.progressSnapshot = { position, duration };
  if (!remotePlayer) progressTickListeners.emit();
}

export function publishDisplayedTrack(): void {
  if (!remotePlayer) displayedTrackListeners.emit();
  displayedTrackHereListeners.emit();
  hereListeners.emit();
}

export function publishPlaybackState(): void {
  if (!remotePlayer) playbackStateListeners.emit();
  playbackStateHereListeners.emit();
  hereListeners.emit();
}

export function publishQueue(): void {
  const currentId = entryIdOf(player.displayedTrack);
  if (
    queueSnapshot.items !== player.queueOrder ||
    queueSnapshot.currentId !== currentId
  ) {
    queueRevision++;
  }
  queueSnapshot = {
    items: player.queueOrder,
    currentId,
    album: player.queueAlbumContext,
  };
  if (!remotePlayer) queueChangedListeners.emit();
  hereListeners.emit();
}

export function publishModes(): void {
  modesSnapshot = { shuffle: player.shuffleOn, repeat: player.repeatMode };
  if (!remotePlayer) modesChangedListeners.emit();
  hereListeners.emit();
}

export function publishSeekHere(): void {
  hereListeners.emit();
}

/**
 * Hear any change to the phone's own player, even while it controls another.
 * Returns unsubscribe.
 */
export function onPlayerHereChange(listener: () => void): () => void {
  wireEngineEvents();
  return hereListeners.add(listener);
}

export function currentQueueRevision(): number {
  return queueRevision;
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

export type ControlledDevice = {
  /** The device's id on the socket. Null while it or this phone is away. */
  clientId: string | null;
  /** Lasts across the device's reconnects. */
  writerId: string;
  name: string;
  kind: ConnectDeviceKind;
  canSetVolume: boolean;
  /** From 0 to 1. */
  volume: number;
  reconnecting: boolean;
};

/** Where a controlled device last said it was. Seconds, and epoch ms. */
export type RemoteAnchor = {
  position: number;
  duration: number;
  at: number;
  playing: boolean;
};

/**
 * The controlled device's player, which the player's hooks show in place of
 * the phone's own while it's set.
 */
export type RemotePlayer = {
  device: ControlledDevice;
  track: PlayerTrack | null;
  playbackState: PlaybackState;
  queue: QueueSnapshot;
  modes: PlayerModes;
  autoplay: boolean;
  anchor: RemoteAnchor;
};

let remotePlayer: RemotePlayer | null = null;
let remoteProgress: TrackProgress = { position: 0, duration: 0 };

function remotePosition({ position, duration, at, playing }: RemoteAnchor) {
  const ran = playing ? Math.max(0, Date.now() - at) / 1000 : 0;
  const shown = Math.max(0, position) + ran;
  return duration > 0 ? Math.min(shown, duration) : shown;
}

/**
 * Show another device's player in place of the phone's, or with null the
 * phone's own again. Hooks hear only what changed.
 */
export function publishRemotePlayer(next: RemotePlayer | null): void {
  const last = remotePlayer;
  if (next === last) return;
  remotePlayer = next;
  const toggled = !last !== !next;
  const shown = <T>(read: (from: RemotePlayer) => T): boolean =>
    toggled || (!!last && !!next && read(last) !== read(next));
  if (shown((from) => from.track)) displayedTrackListeners.emit();
  if (shown((from) => from.playbackState)) playbackStateListeners.emit();
  if (shown((from) => from.queue)) queueChangedListeners.emit();
  if (shown((from) => from.modes)) modesChangedListeners.emit();
  if (shown((from) => from.device) || shown((from) => from.autoplay)) {
    controlledListeners.emit();
  }
  if (next) {
    if (toggled || shown((from) => from.anchor)) {
      remoteProgress = {
        position: remotePosition(next.anchor),
        duration: next.anchor.duration,
      };
      progressTickListeners.emit();
    }
  } else if (toggled) {
    progressTickListeners.emit();
  }
}

/**
 * Hear the shown progress move: each second, and on a seek even while paused.
 * Returns unsubscribe.
 */
export function onShownProgress(listener: () => void): () => void {
  wireEngineEvents();
  return progressTickListeners.add(listener);
}

/** Move the controlled device's progress on, once a second while it plays. */
export function tickRemoteProgress(): void {
  if (!remotePlayer) return;
  const position = remotePosition(remotePlayer.anchor);
  const { duration } = remotePlayer.anchor;
  if (
    Math.floor(position) === Math.floor(remoteProgress.position) &&
    duration === remoteProgress.duration
  ) {
    return;
  }
  remoteProgress = { position, duration };
  progressTickListeners.emit();
}

export function remotePlayerShown(): RemotePlayer | null {
  return remotePlayer;
}

/** The device this phone controls, or null while it plays itself. */
export function controlledDevice(): ControlledDevice | null {
  return remotePlayer?.device ?? null;
}

/**
 * Seconds into the track the player shows: the phone's, or the controlled
 * device's, run on from its last report.
 */
export function shownPosition(): number {
  return remotePlayer ? remotePosition(remotePlayer.anchor) : currentPosition();
}

/*
 * The hooks below each subscribe to one kind of change. The player bar and
 * transport controls read track, state, queue, and modes, so a progress tick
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
const subscribeControlled = makeSubscribe(controlledListeners);
const subscribeDisplayedTrackHere = makeSubscribe(displayedTrackHereListeners);
const subscribePlaybackStateHere = makeSubscribe(playbackStateHereListeners);

const getDisplayedTrack = () =>
  remotePlayer ? remotePlayer.track : player.displayedTrack;
const getTrackHere = () => player.displayedTrack;
const getPlaybackState = () =>
  remotePlayer ? remotePlayer.playbackState : player.playbackState;
const getProgressSnapshot = () =>
  remotePlayer ? remoteProgress : player.progressSnapshot;
const getQueueSnapshot = () =>
  remotePlayer ? remotePlayer.queue : queueSnapshot;
// The bar stays up while the phone controls a device, even an idle one.
const getHasQueue = () => (remotePlayer ? true : hasQueue());
const getModesSnapshot = () =>
  remotePlayer ? remotePlayer.modes : modesSnapshot;

/** The track the player is on, for imperative checks outside hooks. */
export function displayedTrack(): PlayerTrack | null {
  return getDisplayedTrack();
}

/** The track the player is on. It stays visible after the queue runs out. */
export function useCurrentTrack(): PlayerTrack | null {
  return useSyncExternalStore(
    subscribeDisplayedTrack,
    getDisplayedTrack,
    getDisplayedTrack,
  );
}

function subscribeTrackPlayback(listener: () => void): () => void {
  const unsubTrack = subscribeDisplayedTrack(listener);
  const unsubState = subscribePlaybackState(listener);
  return () => {
    unsubTrack();
    unsubState();
  };
}

/**
 * Primitive playback status for one track row:
 * 0 = not current, 1 = current (paused/stopped), 2 = playing, 3 = buffering.
 * Only the 1–2 rows whose status actually changes re-render on play/pause/skip.
 */
export function useTrackPlaybackStatus(trackId: string): 0 | 1 | 2 | 3 {
  const getSnapshot = (): 0 | 1 | 2 | 3 => {
    if (!isSongOf(getDisplayedTrack(), trackId)) return 0;
    const state = getPlaybackState();
    if (state === "playing") return 2;
    if (state === "buffering") return 3;
    return 1;
  };
  return useSyncExternalStore(subscribeTrackPlayback, getSnapshot, getSnapshot);
}

/**
 * The phone's own track, even while it controls another device, for what only
 * the phone shows, such as the lock screen.
 */
export function useTrackHere(): PlayerTrack | null {
  return useSyncExternalStore(
    subscribeDisplayedTrackHere,
    getTrackHere,
    getTrackHere,
  );
}

/** The phone's own track, as useTrackHere gives it, for code with no screen. */
export function trackHere(): PlayerTrack | null {
  return getTrackHere();
}

/** Hear each change of the phone's own track. Returns unsubscribe. */
export function onTrackHere(listener: () => void): () => void {
  return subscribeDisplayedTrackHere(listener);
}

/** What the phone's own player does, even while it controls another device. */
export function usePlaybackStateHere(): PlaybackState {
  return useSyncExternalStore(
    subscribePlaybackStateHere,
    getPlaybackStateHere,
    getPlaybackStateHere,
  );
}

const getPlaybackStateHere = () => player.playbackState;

/** The controlled device's Autoplay, or null while the phone plays itself. */
export function useControlledAutoplay(): boolean | null {
  return useSyncExternalStore(
    subscribeControlled,
    getControlledAutoplay,
    getControlledAutoplay,
  );
}

const getControlledAutoplay = () => remotePlayer?.autoplay ?? null;

/** The device this phone controls, or null while it plays itself. */
export function useControlledDevice(): ControlledDevice | null {
  return useSyncExternalStore(
    subscribeControlled,
    controlledDevice,
    controlledDevice,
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

const getQueueAlbum = () => getQueueSnapshot().album;

/** Only the queue's source context; skips re-renders when track order changes. */
export function useQueueAlbum(): PlayerAlbumContext | null {
  return useSyncExternalStore(
    subscribeQueueChanged,
    getQueueAlbum,
    getQueueAlbum,
  );
}

function subscribeNextTrack(listener: () => void): () => void {
  const unsubscribers = [
    subscribeQueueChanged(listener),
    subscribeModesChanged(listener),
  ];
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

function getNextTrack(): PlayerTrack | null {
  const { items, currentId } = getQueueSnapshot();
  const at = items.findIndex((item) => queueEntryId(item) === currentId);
  if (at < 0) return null;
  const wraps = getModesSnapshot().repeat === "all";
  return items[at + 1] ?? (wraps ? items[0] : null);
}

/** The track ⏭ goes to, or null at the end of the queue. */
export function useNextTrack(): PlayerTrack | null {
  return useSyncExternalStore(subscribeNextTrack, getNextTrack, getNextTrack);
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
