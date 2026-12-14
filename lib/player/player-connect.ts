import * as Burnt from "burnt";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
  isLiveSocketConnected,
  sendLiveMessage,
  subscribeToLiveChannel,
  subscribeToLiveStatus,
} from "@/lib/api/live-socket";
import {
  getLibraryQueue,
  LIBRARY_QUEUE_PAGE,
  type LibraryQueueSpec,
} from "@/lib/api/library-queue";
import type { RadioArtist, RadioSeed } from "@/lib/api/radio";
import { notifyError } from "@/lib/feedback";
import { isRecord } from "@/lib/is-record";
import { createListeners } from "@/lib/listeners";
import {
  albumContextOf,
  arrivingQueue,
  connectSourceOf,
  fitsAsCommand,
  fitsInMessage,
  largestThatFits,
  playableConnectTrack,
  queueWindow,
  repeatModeOf,
  shownConnectTrack,
  toConnectTrack,
  transferPayloadOf,
  windowStart,
} from "@/lib/player/connect-tracks";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import { deviceLabel, playerDeviceName } from "@/lib/player/player-device";
import {
  addItemsToQueue,
  clearFromQueue,
  clearQueueHere,
  hasQueue,
  hereOnly,
  isPlaybackActive,
  loadMovedQueue,
  next,
  onPlaybackStateChange,
  onPlayerHereChange,
  pauseHere,
  playerHere,
  playItemsNext,
  playQueueFrom,
  playQueueItem,
  previous,
  publishRemotePlayer,
  removeFromQueue,
  reorderUpcomingHere,
  restoreUpcomingHere,
  resume,
  seekTo,
  setRemoteRoute,
  setRepeatMode,
  setShuffle,
  startRadio,
  tickRemoteProgress,
  togglePlayback,
  type ControlledDevice,
  type PlayerHere,
  type PlayerModes,
  type QueueSnapshot,
  type RemotePlayer,
  type RemoteRoute,
  type RepeatMode,
} from "@/lib/player/player";
import {
  libraryIdsOf,
  queueEntryId,
  queueTracksToPlayerTracks,
  secondsOf,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import {
  MAX_CONNECT_QUEUE_ENTRIES,
  PLAYER_CONNECT_CHANNEL,
  PLAYER_CONNECT_VERSION,
  type ConnectCommand,
  type ConnectCommandOutcome,
  type ConnectDeviceSummary,
  type ConnectPlayerState,
  type ConnectTrack,
  type ConnectTransferPayload,
  type PlayerConnectChannelMessages,
} from "@/lib/types/player-connect";
import { LIVE_MESSAGE_TYPES } from "@/lib/types/live";
import { addOutputListener, getCurrentOutput } from "@/modules/audio-output";

/*
 * Remote playback between the account's open Aurral players. Aurral passes
 * messages only between players of the socket session's account, and a switch
 * of account ends this session.
 */

/** As the web app waits for an answer. */
const COMMAND_TIMEOUT_MS = 8_000;
/** As the web app spaces volume changes. */
const VOLUME_THROTTLE_MS = 80;
/**
 * How long a lost device is waited for, connected and not. Only while the app
 * is open, so a phone put away for a while finds it again.
 */
const REJOIN_CONNECTED_MS = 15_000;
const REJOIN_DISCONNECTED_MS = 60_000;
/**
 * How long the player waits for a device's first word before showing it
 * anyway. Aurral hands over its last word at once.
 */
const FIRST_STATE_MS = 3_000;
/** A Library queue another player starts here stops at this many songs. */
const LIBRARY_QUEUE_MAX_TRACKS = 500;

const STALE: ConnectCommandOutcome = {
  ok: false,
  error: "Queue changed on target device",
};
const NOTHING_TO_PLAY: ConnectCommandOutcome = {
  ok: false,
  error: "Nothing here can play on this device",
};
const VOLUME_FIXED: ConnectCommandOutcome = {
  ok: false,
  error: "This device's volume is set on the device itself",
};
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = {
  off: "all",
  all: "one",
  one: "off",
};
const REPEAT_CYCLE: RepeatMode[] = ["off", "all", "one"];

type Pending = {
  resolve: (outcome: ConnectCommandOutcome) => void;
  timer: ReturnType<typeof setTimeout>;
};

type Controlled = {
  device: ControlledDevice;
  /** The device's last state, with the queue it last sent. */
  state: ConnectPlayerState | null;
  receivedAt: number;
  /**
   * A clip playing in place of the device's queue, with that queue to give
   * back. `heard` once the device has said it plays the clip.
   */
  aside: {
    clipId: string;
    snapshot: ConnectTransferPayload | null;
    heard: boolean;
  } | null;
  rejoin: ReturnType<typeof setTimeout> | null;
  /**
   * Set until the device first says what it plays. The player keeps showing
   * what it showed meanwhile, not an empty player.
   */
  waiting: ReturnType<typeof setTimeout> | null;
  /** `state` is the queue just moved there, not yet the device's own word. */
  provisional: boolean;
};

type Session = {
  writerId: string;
  name: string;
  ready: Promise<void>;
  helloSent: boolean;
  selfClientId: string | null;
  devices: ConnectDeviceSummary[];
  busyId: string | null;
  controlled: Controlled | null;
  view: RemotePlayer | null;
  shownTracks: Map<string, { json: string; track: PlayerTrack }>;
  ticker: ReturnType<typeof setInterval> | null;
  pending: Map<string, Pending>;
  sequence: number;
  volume: { timer: ReturnType<typeof setTimeout> | null; next: number | null };
  outputLabel: string | null;
  published: {
    signature: string;
    queue: Pick<PlayerHere, "items" | "original" | "album" | "station"> | null;
    window: { start: number; length: number } | null;
  };
  undos: Map<string, { revision: number; run: () => Promise<void> }>;
  stops: (() => void)[];
};

/** The account's other players, for the Connect sheet. */
export type ConnectDevices = {
  devices: ConnectDeviceSummary[];
  /** The device a move or a connection is under way to. */
  busyId: string | null;
};

const NO_DEVICES: ConnectDevices = { devices: [], busyId: null };

let session: Session | null = null;
let devicesSnapshot: ConnectDevices = NO_DEVICES;
const devicesListeners = createListeners();

/**
 * Join the signed-in account's players, until the returned function leaves.
 * Starting again leaves first.
 */
export function startPlayerConnect(): () => void {
  if (session) end(session);
  const s: Session = {
    writerId: "",
    name: "",
    ready: Promise.resolve(),
    helloSent: false,
    selfClientId: null,
    devices: [],
    busyId: null,
    controlled: null,
    view: null,
    shownTracks: new Map(),
    ticker: null,
    pending: new Map(),
    sequence: 0,
    volume: { timer: null, next: null },
    outputLabel: null,
    published: { signature: "", queue: null, window: null },
    undos: new Map(),
    stops: [],
  };
  session = s;
  s.ready = playerDeviceName().then((writerId) => {
    s.writerId = writerId;
    s.name = deviceLabel(writerId);
  });

  const outputs = addOutputListener((output) => {
    if (output) setOutputLabel(s, output.kind === "phone" ? null : output.name);
  });
  s.stops = [
    subscribeToLiveChannel(
      PLAYER_CONNECT_CHANNEL,
      LIVE_MESSAGE_TYPES[PLAYER_CONNECT_CHANNEL],
      (message) => receive(s, message),
    ),
    subscribeToLiveStatus(() => void connectionChanged(s)),
    onPlayerHereChange(() => publishHere(s, false)),
    onPlaybackSettingsChange(() => publishHere(s, false)),
    // A play started on the phone itself, as from the lock screen or a car,
    // brings the music back here.
    onPlaybackStateChange((state) => {
      if (state === "playing" && s.controlled) stopControllingNow(s);
    }),
    () => outputs?.remove(),
    subscribeToAppState(s),
  ];
  getCurrentOutput().then(
    (output) => {
      if (output && session === s) {
        setOutputLabel(s, output.kind === "phone" ? null : output.name);
      }
    },
    () => {},
  );
  if (isLiveSocketConnected()) void connectionChanged(s);

  return function stop(): void {
    if (session === s) end(s);
  };
}

function end(s: Session): void {
  session = null;
  s.stops.forEach((stop) => stop());
  failPending(s, "Signed out");
  if (s.controlled) releaseControlled(s);
  if (s.volume.timer) clearTimeout(s.volume.timer);
  s.undos.clear();
  setDevicesSnapshot(NO_DEVICES);
}

function subscribeToAppState(s: Session): () => void {
  const subscription = AppState.addEventListener("change", (state) => {
    const controlled = s.controlled;
    if (!controlled?.device.reconnecting) return;
    if (state === "active") waitToRejoin(s, controlled);
    else if (controlled.rejoin) {
      clearTimeout(controlled.rejoin);
      controlled.rejoin = null;
    }
  });
  return () => subscription.remove();
}

/*
 * The socket.
 */

async function connectionChanged(s: Session): Promise<void> {
  if (!isLiveSocketConnected()) {
    s.helloSent = false;
    failPending(s, "Connection lost");
    const controlled = s.controlled;
    if (controlled) lose(s, controlled);
    return;
  }
  await s.ready;
  if (session !== s || !isLiveSocketConnected()) return;
  s.published = { signature: "", queue: null, window: null };
  sendHello(s);
  publishHere(s, true);
}

function sendHello(s: Session): void {
  s.helloSent = sendLiveMessage({
    type: "player_hello",
    version: PLAYER_CONNECT_VERSION,
    writerId: s.writerId,
    name: s.name,
    kind: "mobile",
    // The phone's own buttons set its volume.
    canSetVolume: false,
    outputLabel: s.outputLabel,
  });
}

function setOutputLabel(s: Session, label: string | null): void {
  const trimmed = label ? label.slice(0, 120) : null;
  if (trimmed === s.outputLabel) return;
  s.outputLabel = trimmed;
  if (s.helloSent) {
    sendHello(s);
    publishHere(s, false);
  }
}

function receive(s: Session, message: PlayerConnectChannelMessages): void {
  switch (message.type) {
    case "player_roster":
      s.selfClientId = message.selfClientId;
      s.devices = message.devices;
      followRoster(s);
      publishDevices(s);
      return;
    case "player_state_request":
      publishHere(s, true);
      return;
    case "player_state": {
      const controlled = s.controlled;
      if (!controlled || controlled.device.clientId !== message.fromClientId)
        return;
      controlled.state = mergedState(
        controlled.provisional ? null : controlled.state,
        message.state,
      );
      controlled.provisional = false;
      controlled.receivedAt = Date.now();
      stopWaiting(s, controlled);
      showControlled(s);
      followClipAside(s, controlled);
      return;
    }
    case "player_command":
      void answer(s, message.requestId, message.fromClientId, message.command);
      return;
    case "player_command_result": {
      const pending = s.pending.get(message.requestId);
      if (!pending) return;
      s.pending.delete(message.requestId);
      clearTimeout(pending.timer);
      const {
        type: _type,
        requestId: _id,
        fromClientId: _from,
        ...outcome
      } = message;
      pending.resolve(outcome);
      return;
    }
    case "player_detached": {
      const controlled = s.controlled;
      if (controlled && controlled.device.clientId === message.targetClientId)
        lose(s, controlled);
      return;
    }
  }
}

/** A state without its queue keeps the queue sent before. */
function mergedState(
  previous: ConnectPlayerState | null,
  incoming: ConnectPlayerState,
): ConnectPlayerState {
  if (incoming.queueIncluded || !previous) return incoming;
  return {
    ...incoming,
    windowStart: incoming.windowStart ?? previous.windowStart ?? 0,
    queue: previous.queue,
    playbackOrder: previous.playbackOrder,
    source: previous.source,
  };
}

function failPending(s: Session, error: string): void {
  for (const pending of s.pending.values()) {
    clearTimeout(pending.timer);
    pending.resolve({ ok: false, error });
  }
  s.pending.clear();
}

/**
 * Resolves with the player's answer, or a failed one after a timeout or a lost
 * socket. Never rejects.
 */
function sendCommand(
  s: Session,
  targetClientId: string,
  command: ConnectCommand,
): Promise<ConnectCommandOutcome> {
  const requestId = `pocket_${Date.now()}_${++s.sequence}`;
  const message = {
    type: "player_command" as const,
    requestId,
    targetClientId,
    command,
  };
  if (!fitsInMessage(message)) {
    return Promise.resolve({ ok: false, error: "Queue is too large to send" });
  }
  if (!sendLiveMessage(message)) {
    return Promise.resolve({ ok: false, error: "Not connected to server" });
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      s.pending.delete(requestId);
      resolve({ ok: false, error: "Device did not respond" });
    }, COMMAND_TIMEOUT_MS);
    s.pending.set(requestId, { resolve, timer });
  });
}

/*
 * The account's other players.
 */

export function useConnectDevices(): ConnectDevices {
  return useSyncExternalStore(subscribeDevices, getDevices, getDevices);
}

function subscribeDevices(listener: () => void): () => void {
  return devicesListeners.add(listener);
}

function getDevices(): ConnectDevices {
  return devicesSnapshot;
}

function setDevicesSnapshot(next: ConnectDevices): void {
  devicesSnapshot = next;
  devicesListeners.emit();
}

function publishDevices(s: Session): void {
  if (session !== s) return;
  setDevicesSnapshot({
    devices: s.devices.filter((device) => device.clientId !== s.selfClientId),
    busyId: s.busyId,
  });
}

function setBusy(s: Session, clientId: string | null): void {
  s.busyId = clientId;
  publishDevices(s);
}

/*
 * The phone as another player sees it.
 */

/** Tell the players controlling this phone how it now stands. */
function publishHere(s: Session, includeQueue: boolean): void {
  if (!s.helloSent || !isLiveSocketConnected()) return;
  const here = playerHere();
  const published = s.published;
  const queueChanged =
    !published.queue ||
    published.queue.items !== here.items ||
    published.queue.original !== here.original ||
    published.queue.album !== here.album ||
    published.queue.station !== here.station;
  const window = published.window;
  const outside =
    here.currentIndex >= 0 &&
    !!window &&
    (here.currentIndex < window.start ||
      here.currentIndex >= window.start + window.length);
  const withQueue = includeQueue || queueChanged || outside;

  const base = baseState(s, here, window);
  const built = withQueue
    ? stateWithQueue(base, here)
    : { state: base, window: null };
  const signature = signatureOf(built.state);
  if (!built.state.queueIncluded && signature === published.signature) return;
  published.signature = signature;
  if (built.state.queueIncluded) {
    published.queue = here;
    published.window = built.window;
  }
  sendLiveMessage({ type: "player_state", state: built.state });
}

function baseState(
  s: Session,
  here: PlayerHere,
  window: { start: number } | null,
): ConnectPlayerState {
  const current = here.items[here.currentIndex] ?? null;
  const start = window?.start ?? 0;
  return {
    revision: here.revision,
    queueIncluded: false,
    windowStart: start,
    currentIndex:
      here.currentIndex >= 0 && window
        ? here.currentIndex - start
        : here.currentIndex,
    currentTrack: current ? toConnectTrack(current) : null,
    isPlaying: here.playbackState === "playing",
    isStarting: here.playbackState === "buffering",
    isLoading: here.playbackState === "buffering",
    position: Math.max(0, here.position),
    duration: Math.max(0, here.duration),
    volume: 1,
    muted: false,
    canSetVolume: false,
    isShuffleEnabled: here.shuffle,
    repeatMode: here.repeat,
    autoplayEnabled: getPlaybackSettings().autoplay,
    outputLabel: s.outputLabel,
    playbackError: null,
    updatedAt: Date.now(),
  };
}

/** The state with as much of the queue as fits in a message. */
function stateWithQueue(
  base: ConnectPlayerState,
  here: PlayerHere,
): {
  state: ConnectPlayerState;
  window: { start: number; length: number } | null;
} {
  const withQueue = largestThatFits(
    (limit) => {
      const window = queueWindow(here, limit);
      if (!window) {
        // Nothing queued: an empty queue says so.
        return {
          state: {
            ...base,
            queueIncluded: true,
            windowStart: 0,
            queue: [],
            playbackOrder: [],
            currentIndex: -1,
            source: null,
          },
          window: { start: 0, length: 0 },
        };
      }
      return {
        state: {
          ...base,
          queueIncluded: true,
          windowStart: window.windowStart,
          queue: window.queue,
          playbackOrder: window.playbackOrder,
          currentIndex: window.currentIndex,
          source: connectSourceOf(here.album, here.station),
        },
        window: {
          start: window.windowStart,
          length: window.playbackOrder.length,
        },
      };
    },
    ({ state }) => fitsInMessage({ type: "player_state", state }),
  );
  return withQueue ?? { state: base, window: null };
}

/** What a controlling player would see change. Position to the quarter second. */
function signatureOf(state: ConnectPlayerState): string {
  return JSON.stringify([
    state.revision,
    state.windowStart ?? 0,
    state.currentIndex,
    state.currentTrack?.entryId ?? null,
    state.isPlaying,
    state.isStarting,
    Math.round(state.position * 4),
    Math.round(state.duration),
    state.isShuffleEnabled,
    state.repeatMode,
    state.autoplayEnabled,
    state.outputLabel,
  ]);
}

/** The phone's queue as a move sends it, playing on if it plays now. */
function snapshotHere(
  fits: (payload: ConnectTransferPayload) => boolean,
): ConnectTransferPayload | null {
  const here = playerHere();
  return transferPayloadOf(
    here,
    {
      position: here.position,
      isShuffleEnabled: here.shuffle,
      repeatMode: here.repeat,
      source: connectSourceOf(here.album, here.station),
      autoplay: isPlaybackActive(),
    },
    fits,
  );
}

/*
 * Commands from another player, carried out on the phone's own player even
 * while it controls a third.
 */

async function answer(
  s: Session,
  requestId: string,
  fromClientId: string,
  command: ConnectCommand,
): Promise<void> {
  let outcome: ConnectCommandOutcome;
  try {
    outcome = await carryOut(s, command, requestId, fromClientId);
  } catch {
    outcome = { ok: false, error: "Command failed" };
  }
  if (session !== s) return;
  const result = {
    type: "player_command_result" as const,
    requestId,
    toClientId: fromClientId,
    ...outcome,
  };
  sendLiveMessage(
    fitsInMessage(result)
      ? result
      : {
          type: "player_command_result",
          requestId,
          toClientId: fromClientId,
          ok: false,
          error: "Queue is too large to move right now.",
        },
  );
  publishHere(s, false);
}

function isStale(revision: number | undefined): boolean {
  return revision !== undefined && revision !== playerHere().revision;
}

async function carryOut(
  s: Session,
  command: ConnectCommand,
  requestId: string,
  fromClientId: string,
): Promise<ConnectCommandOutcome> {
  switch (command.type) {
    case "toggle_play_pause":
      if (!hasQueue()) return NOTHING_TO_PLAY;
      await hereOnly(() => togglePlayback());
      return { ok: true };
    case "play":
      if (isPlaybackActive()) return { ok: true };
      if (!hasQueue()) return NOTHING_TO_PLAY;
      // Also plays a queue that played out again.
      await hereOnly(() => togglePlayback());
      return { ok: true };
    case "pause":
      await pauseHere();
      return { ok: true };
    case "next":
      await hereOnly(() => next());
      return { ok: true };
    case "previous":
      await hereOnly(() => previous());
      return { ok: true };
    case "seek":
      await hereOnly(() => seekTo(command.position));
      return { ok: true };
    case "set_volume":
    case "set_muted":
    case "toggle_mute":
      return VOLUME_FIXED;
    case "set_shuffle":
      await hereOnly(() => setShuffle(command.enabled));
      return { ok: true };
    case "toggle_shuffle":
      await hereOnly(() => setShuffle(!playerHere().shuffle));
      return { ok: true };
    case "toggle_repeat":
      await hereOnly(() => setRepeatMode(NEXT_REPEAT[playerHere().repeat]));
      return { ok: true };
    case "set_autoplay":
      setPlaybackSettings({ autoplay: command.enabled });
      return { ok: true };
    case "skip_to": {
      if (isStale(command.revision)) return STALE;
      const item = playerHere().items[command.playbackIndex];
      if (!item) return STALE;
      await hereOnly(() => playQueueItem(queueEntryId(item)));
      return { ok: true };
    }
    case "remove_entry": {
      if (isStale(command.revision)) return STALE;
      const here = playerHere();
      // As on the web, the playing song stays: skip it instead.
      const current = here.items[here.currentIndex];
      if (current && queueEntryId(current) === command.entryId) {
        return { ok: true };
      }
      await hereOnly(() => removeFromQueue([command.entryId]));
      return { ok: true };
    }
    case "reorder_upcoming": {
      if (isStale(command.revision)) return STALE;
      const merged = mergeReorderedUpcoming(
        upcomingHere().map(queueEntryId),
        command.entryIds,
      );
      if (!merged || !(await reorderUpcomingHere(merged))) return STALE;
      return { ok: true };
    }
    case "clear_queue":
      return clearHere(s, command.revision);
    case "clear_upcoming":
      return clearUpcoming(s, command.revision);
    case "undo_clear": {
      const undo = s.undos.get(command.undoToken);
      const revision = playerHere().revision;
      if (
        !undo ||
        undo.revision !== revision ||
        (command.expectedRevision !== undefined &&
          command.expectedRevision !== revision)
      ) {
        return STALE;
      }
      s.undos.delete(command.undoToken);
      await undo.run();
      return { ok: true, revision: playerHere().revision };
    }
    case "play_queue":
      return playTracksHere(command.tracks, {
        startTrackId: command.startTrackId,
        album: albumContextOf(command.source),
        shuffle: command.shuffle === true,
      });
    case "queue_next":
    case "add_to_queue": {
      const items = playableTracks(command.tracks);
      if (items.length === 0) return NOTHING_TO_PLAY;
      const started = !hasQueue();
      const album = albumContextOf(command.source);
      const count = await hereOnly(() =>
        command.type === "queue_next"
          ? playItemsNext(items, album)
          : addItemsToQueue(items, album),
      );
      return count > 0
        ? { ok: true, result: started ? "started" : "queued" }
        : NOTHING_TO_PLAY;
    }
    case "start_radio": {
      const seed = radioSeedOf(command.seed);
      if (!seed) return { ok: false, error: "Invalid radio seed" };
      const first = command.first ? playableConnectTrack(command.first) : null;
      const result = await hereOnly(() =>
        startRadio({ seed, label: command.label }, first),
      );
      if (result === "offline") {
        return { ok: false, error: "This device is offline" };
      }
      return result === "started" || first !== null
        ? { ok: true }
        : { ok: false, error: "No similar music in the Library" };
    }
    case "start_library_queue":
      return startLibraryQueueHere(command);
    case "transfer_in": {
      const moved = arrivingQueue(command.snapshot);
      if (!moved) return NOTHING_TO_PLAY;
      const ok = await loadMovedQueue(moved);
      if (!ok) return NOTHING_TO_PLAY;
      // The music is here now, paused or not, so the player shows the phone
      // again, as the web's does.
      if (session === s) stopControllingNow(s);
      return { ok, revision: playerHere().revision };
    }
    case "export_snapshot": {
      // Sized for the answer, which names the asker.
      const snapshot = snapshotHere((payload) =>
        fitsInMessage({
          type: "player_command_result",
          requestId,
          toClientId: fromClientId,
          ok: true,
          snapshot: payload,
        }),
      );
      if (!snapshot && hasQueue()) {
        return { ok: false, error: "Queue is too large to move right now." };
      }
      await pauseHere();
      return { ok: true, ...(snapshot && { snapshot }) };
    }
  }
}

function upcomingHere(): PlayerTrack[] {
  const here = playerHere();
  return here.currentIndex < 0 ? [] : here.items.slice(here.currentIndex + 1);
}

/**
 * The upcoming ids with `reordered`, a part of them, in its new order in the
 * places they held. Null when `reordered` names something not upcoming.
 */
export function mergeReorderedUpcoming(
  upcoming: string[],
  reordered: readonly string[],
): string[] | null {
  if (reordered.length === 0) return upcoming.length === 0 ? [] : null;
  const all = new Set(upcoming);
  const moved = new Set<string>();
  for (const id of reordered) {
    if (!all.has(id) || moved.has(id)) return null;
    moved.add(id);
  }
  let next = 0;
  return upcoming.map((id) => (moved.has(id) ? reordered[next++] : id));
}

function registerUndo(
  s: Session,
  run: () => Promise<void>,
): { revision: number; undoToken: string } {
  const revision = playerHere().revision;
  const undoToken = `undo_${Date.now()}_${++s.sequence}`;
  s.undos.set(undoToken, { revision, run });
  // The web player keeps the last eight.
  while (s.undos.size > 8) {
    const oldest = s.undos.keys().next().value;
    if (oldest === undefined) break;
    s.undos.delete(oldest);
  }
  return { revision, undoToken };
}

async function clearHere(
  s: Session,
  revision: number | undefined,
): Promise<ConnectCommandOutcome> {
  if (isStale(revision)) return STALE;
  const snapshot = snapshotHere(fitsInMessage);
  await clearQueueHere();
  const undo = registerUndo(s, async () => {
    const moved = snapshot && arrivingQueue(snapshot);
    if (moved) await loadMovedQueue(moved);
  });
  return { ok: true, ...undo };
}

async function clearUpcoming(
  s: Session,
  revision: number | undefined,
): Promise<ConnectCommandOutcome> {
  if (isStale(revision)) return STALE;
  const cleared = upcomingHere().filter((item) => !item.autoplay);
  const station = playerHere().station;
  if (cleared.length > 0) {
    await hereOnly(() => clearFromQueue(cleared.map(queueEntryId), "source"));
  }
  const undo = registerUndo(s, () => restoreUpcomingHere(cleared, station));
  return { ok: true, ...undo };
}

function playableTracks(tracks: readonly ConnectTrack[]): PlayerTrack[] {
  return tracks
    .map(playableConnectTrack)
    .filter((item): item is PlayerTrack => item !== null);
}

async function playTracksHere(
  tracks: readonly ConnectTrack[],
  {
    startTrackId,
    album,
    shuffle,
  }: {
    startTrackId: string | number | null | undefined;
    album: PlayerAlbumContext;
    shuffle: boolean;
  },
): Promise<ConnectCommandOutcome> {
  const items = playableTracks(tracks);
  if (items.length === 0) return NOTHING_TO_PLAY;
  const named =
    startTrackId == null
      ? undefined
      : items.find((item) => item.id === String(startTrackId));
  const start =
    named ??
    (shuffle ? items[Math.floor(Math.random() * items.length)] : items[0]);
  const started = await hereOnly(() =>
    playQueueFrom(items, start.id, album, shuffle ? { shuffle } : {}),
  );
  return started ? { ok: true } : NOTHING_TO_PLAY;
}

/** Aurral takes Library ids as strings, and artists by any one field. */
function radioSeedOf(raw: Record<string, unknown>): RadioSeed | null {
  const ids = (value: unknown) =>
    Array.isArray(value)
      ? value.flatMap((id) =>
          typeof id === "string" || typeof id === "number" ? [String(id)] : [],
        )
      : [];
  const artists = Array.isArray(raw.artists)
    ? raw.artists.flatMap((artist): RadioArtist[] => {
        if (!isRecord(artist)) return [];
        const { id, mbid, name } = artist;
        const field = (value: unknown) =>
          typeof value === "string" || typeof value === "number"
            ? String(value)
            : null;
        const found = { id: field(id), mbid: field(mbid), name: field(name) };
        return found.id || found.mbid || found.name ? [found] : [];
      })
    : [];
  const seed = {
    trackIds: ids(raw.trackIds),
    albumIds: ids(raw.albumIds),
    artists,
  };
  return seed.trackIds.length || seed.albumIds.length || artists.length
    ? seed
    : null;
}

function libraryQueueSpecOf(raw: Record<string, unknown>): LibraryQueueSpec {
  const word = (value: unknown) =>
    typeof value === "string" ? value : undefined;
  const { artistId, favorite, nextOffset } = raw;
  return {
    source: word(raw.source),
    query: word(raw.query),
    genre: word(raw.genre),
    status: word(raw.status),
    artistId:
      typeof artistId === "string" || typeof artistId === "number"
        ? artistId
        : undefined,
    favorite: typeof favorite === "boolean" ? favorite : undefined,
    sort: word(raw.sort),
    direction: word(raw.direction),
    nextOffset:
      typeof nextOffset === "number" && Number.isInteger(nextOffset)
        ? Math.max(0, nextOffset)
        : undefined,
  };
}

/**
 * The web fetches a Library queue page by page as it plays. Here the pages
 * come at once, up to `LIBRARY_QUEUE_MAX_TRACKS`.
 */
async function startLibraryQueueHere(
  command: Extract<ConnectCommand, { type: "start_library_queue" }>,
): Promise<ConnectCommandOutcome> {
  const shuffle = command.shuffle === true || playerHere().shuffle;
  const album = albumContextOf(null, command.label);
  const first = command.first ? playableConnectTrack(command.first) : null;
  const initial = playableTracks(command.initialTracks ?? []);
  const partial = command.spec.partial === true;
  if (!first && initial.length > 0 && (!shuffle || !partial)) {
    return playTracksHere(command.initialTracks ?? [], {
      startTrackId: command.startTrackId,
      album,
      shuffle,
    });
  }
  const spec = libraryQueueSpecOf(command.spec);
  const items: PlayerTrack[] = first ? [first] : [];
  let offset = spec.nextOffset ?? 0;
  for (;;) {
    const exclude = shuffle
      ? items.flatMap((item) => {
          const id = libraryIdsOf(item.streamPath)?.libraryTrackId;
          return id ? [id] : [];
        })
      : undefined;
    const page = await getLibraryQueue(spec, { shuffle, offset, exclude });
    const seen = new Set(items.map((item) => item.id));
    items.push(
      ...queueTracksToPlayerTracks(page.tracks).filter(
        (item) => !seen.has(item.id),
      ),
    );
    offset += LIBRARY_QUEUE_PAGE;
    if (
      !page.hasMore ||
      page.tracks.length === 0 ||
      items.length >= LIBRARY_QUEUE_MAX_TRACKS
    ) {
      break;
    }
  }
  if (items.length === 0) return NOTHING_TO_PLAY;
  const started = await hereOnly(() =>
    // Already in Aurral's shuffled order, and the first track leads.
    playQueueFrom(items, items[0].id, album, {}),
  );
  return started ? { ok: true } : NOTHING_TO_PLAY;
}

/*
 * Controlling another player.
 */

function deviceNamed(
  s: Session,
  clientId: string,
): ConnectDeviceSummary | undefined {
  return s.devices.find((device) => device.clientId === clientId);
}

/**
 * Control the device as it is: the player shows and works what plays there,
 * and the phone's own queue waits, paused.
 */
export async function controlDevice(clientId: string): Promise<void> {
  const s = session;
  const device = s && deviceNamed(s, clientId);
  if (!s || !device || clientId === s.selfClientId) return;
  if (s.controlled?.device.clientId === clientId) return;
  setBusy(s, clientId);
  await pauseHere().catch(() => {});
  if (session !== s) return;
  attach(s, device);
}

/**
 * With `seed`, the queue just moved there, the player shows it at once.
 * Without, it shows what it showed until the device answers.
 */
function attach(
  s: Session,
  device: ConnectDeviceSummary,
  seed: ConnectPlayerState | null = null,
): void {
  // A device controlled before stays on show until this one has its say.
  if (s.controlled) releaseControlled(s, { keepShown: true });
  const controlled: Controlled = {
    device: {
      clientId: device.clientId,
      writerId: device.writerId,
      name: device.name,
      kind: device.kind,
      canSetVolume: device.canSetVolume,
      volume: 1,
      reconnecting: false,
    },
    state: seed,
    receivedAt: Date.now(),
    aside: null,
    rejoin: null,
    waiting: null,
    provisional: seed !== null,
  };
  s.controlled = controlled;
  setRemoteRoute(routeFor(s));
  sendLiveMessage({ type: "player_attach", targetClientId: device.clientId });
  if (seed) {
    showControlled(s);
    return;
  }
  setBusy(s, device.clientId);
  controlled.waiting = setTimeout(() => {
    controlled.waiting = null;
    if (s.controlled !== controlled) return;
    stopWaiting(s, controlled);
    showControlled(s);
  }, FIRST_STATE_MS);
}

function stopWaiting(s: Session, controlled: Controlled): void {
  if (controlled.waiting) clearTimeout(controlled.waiting);
  controlled.waiting = null;
  if (s.busyId === controlled.device.clientId) setBusy(s, null);
}

/**
 * The device's player as the queue just moved there leaves it, until the
 * device says so itself: the same tracks, place and modes.
 */
function movedState(
  snapshot: ConnectTransferPayload,
  device: ConnectDeviceSummary,
): ConnectPlayerState {
  const at = snapshot.playbackOrder[snapshot.currentIndex];
  const current = at === undefined ? null : (snapshot.queue[at] ?? null);
  return {
    revision: 0,
    queueIncluded: true,
    windowStart: 0,
    queue: snapshot.queue,
    playbackOrder: snapshot.playbackOrder,
    currentIndex: current ? snapshot.currentIndex : -1,
    currentTrack: current,
    source: snapshot.source,
    isPlaying: snapshot.autoplay,
    isStarting: false,
    isLoading: false,
    position: snapshot.position,
    duration: secondsOf(current?.durationMs),
    volume: 1,
    muted: false,
    // Its volume isn't known yet.
    canSetVolume: false,
    isShuffleEnabled: snapshot.isShuffleEnabled,
    repeatMode: snapshot.repeatMode,
    autoplayEnabled: true,
    outputLabel: device.outputLabel,
    playbackError: null,
    updatedAt: Date.now(),
  };
}

/** Leave the device playing as it is, and play here again. */
export function stopControlling(): void {
  if (session) stopControllingNow(session);
}

function stopControllingNow(s: Session): void {
  if (!s.controlled) return;
  if (s.controlled.device.clientId) {
    sendLiveMessage({ type: "player_attach", targetClientId: null });
  }
  releaseControlled(s);
}

/** With `keepShown`, the player shows the device until another replaces it. */
function releaseControlled(
  s: Session,
  { keepShown = false }: { keepShown?: boolean } = {},
): void {
  const controlled = s.controlled;
  if (controlled?.rejoin) clearTimeout(controlled.rejoin);
  if (controlled) stopWaiting(s, controlled);
  s.controlled = null;
  if (s.volume.timer) clearTimeout(s.volume.timer);
  s.volume = { timer: null, next: null };
  setRemoteRoute(null);
  if (keepShown) return;
  s.view = null;
  s.shownTracks.clear();
  publishRemotePlayer(null);
  followTicker(s);
}

/**
 * The device went away, or this phone's connection did. It stays on show while
 * it may come back, found again by its lasting `writerId`.
 */
function lose(s: Session, controlled: Controlled): void {
  stopWaiting(s, controlled);
  if (!controlled.device.reconnecting) {
    controlled.device = {
      ...controlled.device,
      clientId: null,
      reconnecting: true,
    };
    showControlled(s);
  }
  waitToRejoin(s, controlled);
}

function waitToRejoin(s: Session, controlled: Controlled): void {
  if (controlled.rejoin) clearTimeout(controlled.rejoin);
  controlled.rejoin = null;
  if (AppState.currentState !== "active") return;
  const wait = isLiveSocketConnected()
    ? REJOIN_CONNECTED_MS
    : REJOIN_DISCONNECTED_MS;
  controlled.rejoin = setTimeout(() => {
    if (s.controlled !== controlled || !controlled.device.reconnecting) return;
    const { name } = controlled.device;
    releaseControlled(s);
    // Android shows a toast's title alone.
    notifyError(`Lost the connection to ${name}`);
  }, wait);
}

function followRoster(s: Session): void {
  const controlled = s.controlled;
  if (!controlled) return;
  const device = s.devices.find(
    (entry) =>
      entry.writerId === controlled.device.writerId &&
      entry.clientId !== s.selfClientId,
  );
  if (!device) {
    if (controlled.device.reconnecting) waitToRejoin(s, controlled);
    return;
  }
  const rejoins = controlled.device.reconnecting;
  const renamed =
    device.clientId !== controlled.device.clientId ||
    device.name !== controlled.device.name ||
    device.kind !== controlled.device.kind;
  if (!rejoins && !renamed) return;
  if (controlled.rejoin) clearTimeout(controlled.rejoin);
  controlled.rejoin = null;
  controlled.device = {
    ...controlled.device,
    clientId: device.clientId,
    name: device.name,
    kind: device.kind,
    reconnecting: false,
  };
  showControlled(s);
  if (rejoins) {
    sendLiveMessage({ type: "player_attach", targetClientId: device.clientId });
  }
}

function showControlled(s: Session): void {
  const controlled = s.controlled;
  if (!controlled) return;
  const last = s.view;
  const state = controlled.state;
  const canSetVolume = state?.canSetVolume ?? controlled.device.canSetVolume;
  const volume = state
    ? state.muted
      ? 0
      : state.volume
    : controlled.device.volume;
  if (
    canSetVolume !== controlled.device.canSetVolume ||
    (volume !== controlled.device.volume && !s.volume.timer)
  ) {
    controlled.device = { ...controlled.device, canSetVolume, volume };
  }
  const device =
    last && sameDevice(last.device, controlled.device)
      ? last.device
      : controlled.device;

  const tracks = (state?.queue ?? []).map((track) => shownTrack(s, track));
  const order = state?.playbackOrder ?? tracks.map((_, index) => index);
  const freshItems = order
    .map((index) => tracks[index])
    .filter((item): item is PlayerTrack => !!item);
  const items =
    last && sameItems(last.queue.items, freshItems)
      ? last.queue.items
      : freshItems;
  const current = state?.currentTrack
    ? (items.find(
        (item) => queueEntryId(item) === state.currentTrack?.entryId,
      ) ?? shownTrack(s, state.currentTrack))
    : null;
  pruneShownTracks(s, items, current);

  const album = albumContextOf(state?.source);
  const queue: QueueSnapshot =
    last &&
    last.queue.items === items &&
    last.queue.currentId === (current ? queueEntryId(current) : null) &&
    last.queue.album?.albumTitle === album.albumTitle
      ? last.queue
      : {
          items: items.length > 0 || !current ? items : [current],
          currentId: current ? queueEntryId(current) : null,
          album,
        };
  const freshModes: PlayerModes = {
    shuffle: state?.isShuffleEnabled ?? false,
    repeat: repeatModeOf(state?.repeatMode),
  };
  const modes =
    last &&
    last.modes.shuffle === freshModes.shuffle &&
    last.modes.repeat === freshModes.repeat
      ? last.modes
      : freshModes;
  const playing = state?.isPlaying ?? false;

  const view: RemotePlayer = {
    device,
    track: current,
    playbackState: playing
      ? "playing"
      : state?.isStarting || state?.isLoading
        ? "buffering"
        : current
          ? "paused"
          : "stopped",
    queue,
    modes,
    autoplay: state?.autoplayEnabled ?? true,
    anchor: {
      position: state?.position ?? 0,
      duration: state?.duration || current?.duration || 0,
      at: controlled.receivedAt,
      playing,
    },
  };
  s.view = view;
  publishRemotePlayer(view);
  followTicker(s);
}

function sameDevice(a: ControlledDevice, b: ControlledDevice): boolean {
  return (
    a.clientId === b.clientId &&
    a.writerId === b.writerId &&
    a.name === b.name &&
    a.kind === b.kind &&
    a.canSetVolume === b.canSetVolume &&
    a.volume === b.volume &&
    a.reconnecting === b.reconnecting
  );
}

function sameItems(a: PlayerTrack[], b: PlayerTrack[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** One object per entry while it stays the same, so lists don't redraw. */
function shownTrack(s: Session, track: ConnectTrack): PlayerTrack {
  const json = JSON.stringify(track);
  const cached = s.shownTracks.get(track.entryId);
  if (cached?.json === json) return cached.track;
  const shown = shownConnectTrack(track);
  s.shownTracks.set(track.entryId, { json, track: shown });
  return shown;
}

function pruneShownTracks(
  s: Session,
  items: PlayerTrack[],
  current: PlayerTrack | null,
): void {
  if (s.shownTracks.size <= MAX_CONNECT_QUEUE_ENTRIES) return;
  const kept = new Set(items.map(queueEntryId));
  if (current) kept.add(queueEntryId(current));
  for (const id of s.shownTracks.keys()) {
    if (!kept.has(id)) s.shownTracks.delete(id);
  }
}

/** The shown position moves on, once a second, while the device plays. */
function followTicker(s: Session): void {
  const ticking = !!s.view?.anchor.playing;
  if (ticking && !s.ticker) {
    s.ticker = setInterval(tickRemoteProgress, 1_000);
  } else if (!ticking && s.ticker) {
    clearInterval(s.ticker);
    s.ticker = null;
  }
}

/**
 * A browser won't start audio until it's been clicked, so the listener is told
 * where to tap. Android shows a toast's title alone.
 */
function noticeBlocked(outcome: ConnectCommandOutcome, name: string): void {
  if (outcome.ok && outcome.autoplayBlocked) {
    Burnt.toast({
      title: `Tap Play on ${name} to start the music`,
      preset: "none",
    });
  }
}

/** A command the listener made, which answers with a toast when it fails. */
async function control(
  s: Session,
  command: ConnectCommand,
): Promise<ConnectCommandOutcome> {
  const controlled = s.controlled;
  if (!controlled) return { ok: false };
  const outcome = controlled.device.clientId
    ? await sendCommand(s, controlled.device.clientId, command)
    : { ok: false, error: "Not connected to server" };
  if (
    !outcome.ok &&
    outcome.error !== STALE.error &&
    s.controlled === controlled
  ) {
    // Android shows a toast's title alone.
    notifyError(`Couldn't reach ${controlled.device.name}`);
  }
  noticeBlocked(outcome, controlled.device.name);
  return outcome;
}

/** As `control`, for a play whose caller reports the failure itself. */
async function controlOrThrow(
  s: Session,
  command: ConnectCommand,
): Promise<ConnectCommandOutcome> {
  const controlled = s.controlled;
  if (!controlled?.device.clientId) {
    throw new Error(
      `Not connected to ${controlled?.device.name ?? "the device"}`,
    );
  }
  const outcome = await sendCommand(s, controlled.device.clientId, command);
  if (!outcome.ok) {
    throw new Error(
      outcome.error ?? `Couldn't reach ${controlled.device.name}`,
    );
  }
  noticeBlocked(outcome, controlled.device.name);
  return outcome;
}

/** The tracks as they're sent: around the start, as many as fit. */
function tracksToSend(
  s: Session,
  items: PlayerTrack[],
  startId: string | null,
  wrap: (tracks: ConnectTrack[]) => ConnectCommand,
): ConnectTrack[] {
  const tracks = items.flatMap((item) => {
    const track = toConnectTrack(item, `in:${queueEntryId(item)}`);
    return track ? [track] : [];
  });
  const start = Math.max(
    0,
    tracks.findIndex((track) => track.id === startId),
  );
  const target = s.controlled?.device.clientId ?? "";
  const window = largestThatFits(
    (limit) => {
      const from = windowStart(tracks.length, start, limit);
      return tracks.slice(from, from + limit);
    },
    (candidate) => fitsAsCommand(target, wrap(candidate)),
  );
  return window ?? tracks.slice(start, start + 1);
}

function routeFor(s: Session): RemoteRoute {
  const send = async (command: ConnectCommand) => {
    await control(s, command);
  };
  const currentView = () => s.view;
  const windowStart = () => s.controlled?.state?.windowStart ?? 0;
  // A moved queue's revision is the device's to say.
  const revision = () =>
    s.controlled?.provisional ? undefined : s.controlled?.state?.revision;
  // One at a time, by the device's own entry ids, stopping at a refusal.
  const removeEach = async (entryIds: readonly string[]) => {
    for (const entryId of entryIds) {
      const outcome = await control(s, { type: "remove_entry", entryId });
      if (!outcome.ok) return;
    }
  };

  return {
    togglePlayback: () => send({ type: "toggle_play_pause" }),
    pause: () => send({ type: "pause" }),
    resume: () => send({ type: "play" }),
    next: async () => {
      if (s.controlled?.aside) {
        await giveQueueBack(s, currentView()?.anchor.playing ?? false);
        return;
      }
      await send({ type: "next" });
    },
    previous: () => send({ type: "previous" }),
    seekTo: async (position) => {
      const controlled = s.controlled;
      const at = Math.max(0, position);
      // Shown at once; the device's next word sets it right.
      if (controlled?.state) {
        controlled.state = { ...controlled.state, position: at };
        controlled.receivedAt = Date.now();
        showControlled(s);
      }
      await send({ type: "seek", position: at });
    },
    setShuffle: (on) => send({ type: "set_shuffle", enabled: on }),
    setAutoplay: (on) => send({ type: "set_autoplay", enabled: on }),
    setRepeatMode: async (mode) => {
      // The web only cycles off, all, one.
      const from = REPEAT_CYCLE.indexOf(currentView()?.modes.repeat ?? "off");
      const steps = (REPEAT_CYCLE.indexOf(mode) - from + 3) % 3;
      for (let step = 0; step < steps; step++) {
        const outcome = await control(s, { type: "toggle_repeat" });
        if (!outcome.ok) return;
      }
    },
    playQueueItem: async (entryId) => {
      const index =
        currentView()?.queue.items.findIndex(
          (item) => queueEntryId(item) === entryId,
        ) ?? -1;
      if (index < 0) return;
      await send({
        type: "skip_to",
        playbackIndex: windowStart() + index,
        revision: revision(),
      });
    },
    removeFromQueue: removeEach,
    clearFromQueue: async (entryIds, section) => {
      // Everything ahead but Autoplay's, as the web clears it.
      if (section === "source") {
        await send({ type: "clear_upcoming", revision: revision() });
        return;
      }
      await removeEach(entryIds);
    },
    moveInQueue: async (entryId, beforeId) => {
      const view = currentView();
      if (!view) return;
      const at = view.queue.items.findIndex(
        (item) => queueEntryId(item) === view.queue.currentId,
      );
      const upcoming = view.queue.items.slice(at + 1).map(queueEntryId);
      if (!upcoming.includes(entryId)) return;
      const rest = upcoming.filter((id) => id !== entryId);
      const to = beforeId === null ? rest.length : rest.indexOf(beforeId);
      if (to < 0) return;
      rest.splice(to, 0, entryId);
      await send({
        type: "reorder_upcoming",
        entryIds: rest,
        revision: revision(),
      });
    },
    play: async (items, startId, album, shuffle) => {
      if (shuffle === false && currentView()?.modes.shuffle) {
        await controlOrThrow(s, { type: "set_shuffle", enabled: false });
      }
      const source = connectSourceOf(album, null);
      const wrap = (tracks: ConnectTrack[]): ConnectCommand => ({
        type: "play_queue",
        tracks,
        startTrackId: startId,
        source,
        ...(shuffle && { shuffle: true }),
      });
      const tracks = tracksToSend(s, items, startId, wrap);
      if (tracks.length === 0) return false;
      await controlOrThrow(s, wrap(tracks));
      return true;
    },
    queue: async (items, album, where) => {
      const source = connectSourceOf(album, null);
      const wrap = (tracks: ConnectTrack[]): ConnectCommand => ({
        type: where === "next" ? "queue_next" : "add_to_queue",
        tracks,
        source,
      });
      const tracks = tracksToSend(s, items, null, wrap);
      if (tracks.length === 0) return 0;
      await controlOrThrow(s, wrap(tracks));
      return tracks.length;
    },
    startRadio: async (station, first) => {
      const sent = first ? toConnectTrack(first, `in:${first.id}`) : null;
      await controlOrThrow(s, {
        type: "start_radio",
        seed: station.seed,
        label: station.label,
        first: sent,
      });
      return "started";
    },
    playClip: async (item) => {
      const track = clipToSend(item);
      if (!track) return;
      await send({
        type: "play_queue",
        tracks: [track],
        startTrackId: track.id,
      });
    },
    pauseClip: async () => {
      if (currentView()?.track?.isPreview) await send({ type: "pause" });
    },
    playInPlaceOfQueue: (item) => playClipAside(s, item),
    returnToQueue: async (clipId) => {
      const aside = s.controlled?.aside;
      if (!aside || (clipId !== undefined && aside.clipId !== clipId)) return;
      await giveQueueBack(s, false);
    },
    clipInPlaceOfQueue: () => s.controlled?.aside?.clipId ?? null,
  };
}

/** A clip as the device takes it, by its own id. */
function clipToSend(item: PlayerTrack): ConnectTrack | null {
  return toConnectTrack({ ...item, isPreview: true }, item.id);
}

/**
 * Play a clip in the place of the device's queue, which comes back paused
 * where it was once the clip is done, as it does on the phone.
 */
async function playClipAside(s: Session, item: PlayerTrack): Promise<void> {
  const controlled = s.controlled;
  const track = clipToSend(item);
  if (!controlled || !track) return;
  if (!controlled.aside) {
    const exported = await control(s, { type: "export_snapshot" });
    if (!exported.ok || s.controlled !== controlled) return;
    controlled.aside = {
      clipId: item.id,
      snapshot: exported.snapshot ?? null,
      heard: false,
    };
  } else {
    controlled.aside = { ...controlled.aside, clipId: item.id, heard: false };
  }
  const outcome = await control(s, {
    type: "play_queue",
    tracks: [track],
    startTrackId: track.id,
  });
  if (!outcome.ok && s.controlled === controlled) await giveQueueBack(s, false);
}

async function giveQueueBack(s: Session, play: boolean): Promise<void> {
  const controlled = s.controlled;
  const aside = controlled?.aside;
  if (!controlled || !aside) return;
  controlled.aside = null;
  if (aside.snapshot) {
    await control(s, {
      type: "transfer_in",
      snapshot: { ...aside.snapshot, autoplay: play },
    });
  } else {
    await control(s, { type: "clear_queue" });
  }
}

/** A clip in the queue's place that has played out gives the queue back. */
function followClipAside(s: Session, controlled: Controlled): void {
  const aside = controlled.aside;
  const view = s.view;
  if (!aside || !view) return;
  const onClip = view.track?.id === aside.clipId;
  if (onClip && !aside.heard) {
    controlled.aside = { ...aside, heard: true };
    return;
  }
  if (!aside.heard) return;
  const { position, duration, playing } = view.anchor;
  const ended = onClip && !playing && duration > 0 && position >= duration - 1;
  if (ended || !view.track) {
    void giveQueueBack(s, false);
  } else if (!onClip) {
    // Something else plays there now, in the queue's place.
    controlled.aside = null;
  }
}

/** From 0 to 1. Shown at once, and sent at most once per `VOLUME_THROTTLE_MS`. */
export function setDeviceVolume(volume: number): void {
  const s = session;
  const controlled = s?.controlled;
  if (!s || !controlled?.device.canSetVolume) return;
  const clamped = Math.max(0, Math.min(1, volume));
  controlled.device = { ...controlled.device, volume: clamped };
  showControlled(s);
  s.volume.next = clamped;
  if (s.volume.timer) return;
  const send = () => {
    const next = s.volume.next;
    s.volume.next = null;
    if (next === null || s.controlled !== controlled) {
      s.volume.timer = null;
      return;
    }
    void control(s, { type: "set_volume", volume: next });
    s.volume.timer = setTimeout(send, VOLUME_THROTTLE_MS);
  };
  send();
}

/**
 * Move the music, from the phone or the device controlled now, to `clientId`
 * and control it there. False when it couldn't move.
 */
export async function moveToDevice(clientId: string): Promise<boolean> {
  const s = session;
  const target = s && deviceNamed(s, clientId);
  if (!s || !target || clientId === s.selfClientId) return false;
  setBusy(s, clientId);
  try {
    const from = s.controlled?.device.clientId ?? null;
    let snapshot: ConnectTransferPayload | null;
    const transfer = (payload: ConnectTransferPayload) =>
      fitsAsCommand(clientId, { type: "transfer_in", snapshot: payload });
    const playedHere = !from && isPlaybackActive();
    const revisionHere = playerHere().revision;
    if (from) {
      if (from === clientId) return true;
      const exported = await sendCommand(s, from, { type: "export_snapshot" });
      if (!exported.ok) {
        notifyError(`Couldn't reach ${s.controlled?.device.name ?? "it"}`);
        return false;
      }
      snapshot = exported.snapshot ?? null;
      if (snapshot && !transfer(snapshot)) {
        notifyError("This queue is too long to move");
        return false;
      }
    } else {
      snapshot = snapshotHere(transfer);
      if (!snapshot && hasQueue()) {
        notifyError("This queue is too long to move");
        return false;
      }
      await pauseHere().catch(() => {});
    }
    if (!snapshot) {
      if (session === s) attach(s, target);
      return true;
    }
    const outcome = await sendCommand(s, clientId, {
      type: "transfer_in",
      snapshot,
    });
    if (session !== s) return false;
    if (!outcome.ok) {
      notifyError(`Couldn't move playback to ${target.name}`);
      // The music carries on where it was.
      if (from) void sendCommand(s, from, { type: "play" });
      else if (playedHere) void hereOnly(() => resume()).catch(() => {});
      return false;
    }
    noticeBlocked(outcome, target.name);
    const device = deviceNamed(s, clientId) ?? target;
    // On show at once, so the player never empties on the way.
    attach(s, device, movedState(snapshot, device));
    // The phone's queue moved, unless the listener changed it meanwhile.
    if (!from && playerHere().revision === revisionHere) {
      await clearQueueHere().catch(() => {});
    }
    return true;
  } finally {
    if (session === s) setBusy(s, null);
  }
}

/**
 * Bring the controlled device's music to the phone, where it was, and play
 * here again. False when it couldn't.
 */
export async function playHere(): Promise<boolean> {
  const s = session;
  const controlled = s?.controlled;
  const clientId = controlled?.device.clientId;
  if (!s || !controlled || !clientId) {
    stopControlling();
    return false;
  }
  return bringHere(s, clientId, controlled.device.name);
}

/**
 * Bring another device's music to the phone, where it was, pausing it there.
 * False when it couldn't.
 */
export async function moveHere(clientId: string): Promise<boolean> {
  const s = session;
  const device = s && deviceNamed(s, clientId);
  if (!s || !device || clientId === s.selfClientId) return false;
  return bringHere(s, clientId, device.name);
}

/**
 * The device pauses and hands its queue over, keeping its own copy, and the
 * phone plays it on from there. A device the phone controlled stays on show
 * until the queue is ready here, so the phone's old queue never shows.
 */
async function bringHere(
  s: Session,
  clientId: string,
  name: string,
): Promise<boolean> {
  const controlled = s.controlled;
  const fromControlled = controlled?.device.clientId === clientId;
  const wasPlaying = fromControlled
    ? (s.view?.anchor.playing ?? false)
    : (deviceNamed(s, clientId)?.isPlaying ?? false);
  setBusy(s, clientId);
  try {
    const exported = await sendCommand(s, clientId, {
      type: "export_snapshot",
    });
    if (session !== s) return false;
    if (!exported.ok) {
      notifyError(`Couldn't reach ${name}`);
      // It may have paused before its answer went missing: it plays on.
      if (wasPlaying) void sendCommand(s, clientId, { type: "play" });
      return false;
    }
    const { snapshot } = exported;
    // Nothing to bring from the device the phone controls just ends the
    // control.
    if (!snapshot && !fromControlled) {
      notifyError(`Nothing is queued on ${name}`);
      return false;
    }
    const moved = snapshot && arrivingQueue(snapshot);
    if (snapshot && !moved) {
      notifyError(`Couldn't play ${name}'s queue here`);
      // It plays on where it was.
      if (snapshot.autoplay) void sendCommand(s, clientId, { type: "play" });
      return false;
    }
    // A play here ends the control by itself.
    const loaded = moved ? await loadMovedQueue(moved) : true;
    if (controlled && s.controlled === controlled) stopControllingNow(s);
    if (!loaded) {
      notifyError(`Couldn't play ${name}'s queue here`);
      return false;
    }
    return true;
  } finally {
    if (session === s) setBusy(s, null);
  }
}
