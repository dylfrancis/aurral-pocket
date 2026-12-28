// Backed by maps, so the phone's name and the saved queue are read back.
const mockKeychain = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 6,
  getItemAsync: jest.fn((key: string) =>
    Promise.resolve(mockKeychain.get(key) ?? null),
  ),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockKeychain.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn(),
}));

const mockStore = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn((key: string) =>
    Promise.resolve(mockStore.get(key) ?? null),
  ),
  setItem: jest.fn((key: string, value: string) => {
    mockStore.set(key, value);
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    mockStore.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock("expo/fetch", () => ({
  fetch: () => Promise.resolve({ status: 206 }),
}));
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => false,
  isMetered: () => false,
  onMeteredChange: () => () => {},
  networkKnown: () => Promise.resolve(),
  onNetworkChange: () => () => {},
}));
jest.mock("@/lib/offline/saved-library", () => ({
  savedFilePath: () => null,
  savedLoudness: () => undefined,
  canPlayNow: () => true,
  savedLibraryReady: () => Promise.resolve(),
  savedTranscode: () => undefined,
  savedCopyQuality: () => undefined,
  isSavedFilePath: () => false,
  onSavedFilesChange: () => () => {},
  setPlayingTrack: () => {},
}));
jest.mock("@/lib/offline/audio-cache", () => ({
  sessionRefused: () => false,
  cachedFilePath: () => null,
  conversionEndsBefore: () => Promise.resolve(false),
  checkConversion: () => Promise.resolve(false),
  cachedTranscode: () => undefined,
  cancelTranscodes: () => {},
  audioCacheReady: () => Promise.resolve(),
  markPlayed: () => {},
  setStreamAheadReader: () => {},
  setPrefetchWindow: () => {},
  onCachedFilesChange: () => () => {},
}));
const mockLibraryRadio = jest.fn();
jest.mock("@/lib/api/radio", () => ({
  getLibraryRadio: (...args: unknown[]) => mockLibraryRadio(...args),
}));
const mockLibraryQueue = jest.fn();
jest.mock("@/lib/api/library-queue", () => ({
  LIBRARY_QUEUE_PAGE: 100,
  getLibraryQueue: (...args: unknown[]) => mockLibraryQueue(...args),
}));
const mockNotifyError = jest.fn();
jest.mock("@/lib/feedback", () => ({
  notifyError: (...args: unknown[]) => mockNotifyError(...args),
  notifyDone: jest.fn(),
}));
jest.mock("@/lib/api/live-socket", () => require("@/test-support/live-socket"));

import { act, renderHook } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { AppState, type AppStateStatus } from "react-native";
import { IS_ANDROID } from "@/constants/platform";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  controlledDevice,
  forgetQueue,
  onTrackStarted,
  playAlbumFromTrack,
  playItem,
  playNextInQueue,
  playQueueFrom,
  playQueueItem,
  removeFromQueue,
  seekTo,
  setAutoplay,
  setShuffle,
  togglePlayback,
  useControlledAutoplay,
  useControlledDevice,
  useCurrentTrack,
  usePlaybackState,
  usePlayerModes,
  useQueue,
} from "@/lib/player/player";
import {
  controlDevice,
  mergeReorderedUpcoming,
  moveHere,
  moveToDevice,
  playHere,
  startPlayerConnect,
  stopControlling,
  useConnectDevices,
} from "@/lib/player/player-connect";
import { fitsAsCommand } from "@/lib/player/connect-tracks";
import {
  toPlayerTrack,
  type PlayerAlbumContext,
} from "@/lib/player/track-item";
import type { Track } from "@/lib/types/library";
import type {
  ConnectCommand,
  ConnectDeviceSummary,
  ConnectPlayerState,
  ConnectTrack,
  ConnectTransferPayload,
} from "@/lib/types/player-connect";
import { mockLive } from "@/test-support/live-socket";
import { PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const engineControls = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const SERVER = "https://test.example";
const TOKEN = "test-token-123";
const THIS_PHONE = "Aurral Pocket on iPhone 0a1b";
const SELF = "client-phone";
const WEB = "client-web";

const album = {
  albumTitle: "OK Computer",
  artistName: "Radiohead",
  coverPath: "/api/library/artwork/album/12",
  artworkUrl: null,
  albumMbid: "mb-ok-computer",
  artistMbid: "mb-radiohead",
  albumRef: "12",
};

function track(id: string): Track {
  return {
    id,
    mbid: `mb-${id}`,
    trackName: `Track ${id}`,
    title: `Track ${id}`,
    trackNumber: Number(id),
    hasFile: true,
    size: 9_000_000,
    quality: "FLAC",
    streamPath: `/library/stream/12/${id}`,
    streamFormat: "flac",
    durationMs: 200_000,
    available: true,
  };
}

const okComputer = [track("71"), track("72"), track("73")];

/** A track as POST /library/tracks/queue answers. */
function libraryQueueTrack(id: string) {
  return {
    id,
    title: `Song ${id}`,
    artist: "Test Artist",
    album: "Test Album",
    streamPath: `/library/stream/1/${id}`,
    streamFormat: "flac",
    quality: null,
    durationMs: 40_000,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    libraryTrackId: Number(id),
    libraryAlbumId: 1,
    libraryArtistId: 1,
    artworkUrl: "/api/library/albums/1/cover?v=1",
    artworkSource: "album",
  };
}

function webDevice(
  overrides: Partial<ConnectDeviceSummary> = {},
): ConnectDeviceSummary {
  return {
    clientId: WEB,
    writerId: "Aurral web 1a2b3c4d",
    name: "Chrome on Mac",
    kind: "web",
    canSetVolume: true,
    outputLabel: null,
    hasQueue: true,
    isPlaying: true,
    trackTitle: "Roads",
    trackArtist: "Portishead",
    ...overrides,
  };
}

function phoneDevice(): ConnectDeviceSummary {
  return {
    ...webDevice(),
    clientId: SELF,
    writerId: THIS_PHONE,
    name: "Aurral Pocket on iPhone",
    kind: "mobile",
    canSetVolume: false,
    hasQueue: false,
    isPlaying: false,
    trackTitle: null,
    trackArtist: null,
  };
}

/** A track as Aurral 3.4.0's web player sends it, paths without the /api. */
function webTrack(id: string, overrides: Partial<ConnectTrack> = {}) {
  return {
    entryId: `q${id}`,
    id,
    title: `Roads ${id}`,
    artist: "Portishead",
    album: "Dummy",
    src: `/library/stream/30/${id}`,
    artwork: "/library/albums/30/cover?v=487df8eaf3db",
    artworkSource: "album",
    streamFormat: "flac",
    durationMs: 300_000,
    recordHistory: true,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    libraryTrackId: Number(id),
    libraryAlbumId: 30,
    libraryArtistId: 5,
    favoriteId: null,
    queueSource: null,
    ...overrides,
  } satisfies ConnectTrack;
}

function webState(
  overrides: Partial<ConnectPlayerState> = {},
): ConnectPlayerState {
  return {
    revision: 7,
    queueIncluded: true,
    windowStart: 0,
    queue: [webTrack("81"), webTrack("82"), webTrack("83")],
    playbackOrder: [0, 1, 2],
    currentIndex: 1,
    currentTrack: webTrack("82"),
    source: { type: "album", id: "30", label: "Dummy" },
    isPlaying: true,
    isStarting: false,
    isLoading: false,
    position: 60,
    duration: 300,
    volume: 0.5,
    muted: false,
    canSetVolume: true,
    isShuffleEnabled: false,
    repeatMode: "off",
    autoplayEnabled: true,
    outputLabel: null,
    playbackError: null,
    updatedAt: 1,
    ...overrides,
  };
}

/** Lets storage reads, the player's chain and the answers land. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function roster(devices: ConnectDeviceSummary[]): void {
  mockLive.push({
    channel: "player-connect",
    type: "player_roster",
    selfClientId: SELF,
    devices,
  });
}

function fromWeb(command: ConnectCommand, requestId = "r1"): void {
  mockLive.push({
    channel: "player-connect",
    type: "player_command",
    requestId,
    fromClientId: WEB,
    command,
  });
}

function webSends(state: ConnectPlayerState, fromClientId = WEB): void {
  mockLive.push({
    channel: "player-connect",
    type: "player_state",
    fromClientId,
    state,
  });
}

/** Messages of `type` the phone has sent in this test. */
function sent<T = Record<string, unknown>>(type: string): T[] {
  return mockLive
    .sent()
    .filter((message) => message.type === type) as unknown as T[];
}

type SentCommand = {
  requestId: string;
  targetClientId: string;
  command: ConnectCommand;
};

function lastCommand(): SentCommand {
  const commands = sent<SentCommand>("player_command");
  return commands[commands.length - 1];
}

/** Answer the phone's last command as the device would. */
function answer(outcome: Record<string, unknown> = { ok: true }): void {
  const { requestId, targetClientId } = lastCommand();
  mockLive.push({
    channel: "player-connect",
    type: "player_command_result",
    requestId,
    fromClientId: targetClientId,
    ...outcome,
  });
}

function lastResult(): Record<string, unknown> {
  const results = sent("player_command_result");
  return results[results.length - 1];
}

// Jest's AppState holds no state of its own, so a test sets one.
const testedAppState = AppState as { currentState: unknown };
const presetAppState = testedAppState.currentState;

let engine: {
  trackChange: Parameters<typeof manager.subscribeToTrackChange>[0];
  stateChange: Parameters<typeof manager.subscribeToPlaybackState>[0];
};
let enginePlaylist: string[] = [];
const appStateListeners = new Set<(state: AppStateStatus) => void>();
let stop: () => void = () => {};
const spies: jest.SpyInstance[] = [];

function moveTo(id: string): void {
  engine.trackChange({
    id,
    title: "",
    artist: "",
    album: "",
    duration: 0,
    url: "",
  });
}

/** Signed in, with the socket up and the account's other player listed. */
async function connected(devices = [phoneDevice(), webDevice()]) {
  stop = startPlayerConnect();
  await act(async () => {
    mockLive.setConnected(true);
    await settle();
    roster(devices);
  });
}

beforeAll(() => {
  onTrackStarted(() => {})();
  engine = {
    trackChange: manager.subscribeToTrackChange.mock.calls[0][0],
    stateChange: manager.subscribeToPlaybackState.mock.calls[0][0],
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockKeychain.clear();
  mockKeychain.set("player_device", THIS_PHONE);
  mockLive.reset();
  setBaseUrl(SERVER);
  setAuthToken(TOKEN);
  mockLibraryRadio.mockResolvedValue([]);
  spies.push(
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        appStateListeners.add(listener);
        return { remove: () => appStateListeners.delete(listener) };
      }),
  );
  testedAppState.currentState = "active";
  enginePlaylist = [];
  queue.createPlaylist.mockImplementation(() => {
    enginePlaylist = [];
    return Promise.resolve("playlist-1");
  });
  queue.addTracksToPlaylist.mockImplementation((_, tracks, at) => {
    const ids = tracks.map((t) => t.id);
    if (at === undefined) enginePlaylist.push(...ids);
    else enginePlaylist.splice(at, 0, ...ids);
    return Promise.resolve();
  });
  queue.removeTracksFromPlaylist.mockImplementation((_, ids) => {
    enginePlaylist = enginePlaylist.filter((id) => !ids.includes(id));
    return Promise.resolve();
  });
});

afterEach(async () => {
  await act(async () => {
    stop();
    await forgetQueue();
  });
  engine.stateChange("stopped", undefined);
  setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
  jest.useRealTimers();
  testedAppState.currentState = presetAppState;
  spies.splice(0).forEach((spy) => spy.mockRestore());
  jest.restoreAllMocks();
});

describe("the phone as one of the account's players", () => {
  it("says hello under the name it saves the queue under", async () => {
    await connected();
    expect(sent("player_hello")).toEqual([
      {
        type: "player_hello",
        version: 1,
        writerId: THIS_PHONE,
        name: "Aurral Pocket on iPhone",
        kind: "mobile",
        canSetVolume: false,
        outputLabel: null,
      },
    ]);
    // And says straight away that it plays nothing.
    expect(sent("player_state")[0]).toMatchObject({
      state: { queueIncluded: true, queue: [], currentIndex: -1 },
    });
  });

  it("lists the account's other players, not itself", async () => {
    await connected();
    const { result } = await renderHook(() => useConnectDevices());
    expect(result.current.devices.map((device) => device.clientId)).toEqual([
      WEB,
    ]);
  });

  it("tells the other players what it plays, without its session token", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[1], album);
      moveTo("72");
      engine.stateChange("playing", undefined);
      await settle();
    });
    const states = sent<{ state: ConnectPlayerState }>("player_state");
    const last = states[states.length - 1].state;
    expect(last).toMatchObject({
      currentIndex: 1,
      currentTrack: { id: "72", src: "/api/library/stream/12/72" },
      isPlaying: true,
      canSetVolume: false,
    });
    const withQueue = states.filter(({ state }) => state.queueIncluded);
    expect(withQueue[withQueue.length - 1].state).toMatchObject({
      queue: [{ id: "71" }, { id: "72" }, { id: "73" }],
      source: { type: "album", id: "12", label: "OK Computer" },
    });
    expect(JSON.stringify(mockLive.sent())).not.toContain(TOKEN);
  });

  it("pauses when another player asks, and says it did", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      engine.stateChange("playing", undefined);
      fromWeb({ type: "pause" }, "r-pause");
      await settle();
    });
    expect(engineControls.pause).toHaveBeenCalled();
    expect(lastResult()).toEqual({
      type: "player_command_result",
      requestId: "r-pause",
      toClientId: WEB,
      ok: true,
    });
  });

  it("plays a queue another player sends, from this phone's session", async () => {
    await connected();
    await act(async () => {
      fromWeb({
        type: "play_queue",
        tracks: [webTrack("81"), webTrack("82")],
        startTrackId: "82",
        source: { type: "album", id: "30", label: "Dummy" },
      });
      await settle();
    });
    expect(enginePlaylist).toEqual(["81", "82"]);
    const urls = queue.addTracksToPlaylist.mock.calls[0][1].map((t) => t.url);
    expect(urls[0]).toBe(`${SERVER}/api/library/stream/30/81?token=${TOKEN}`);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
    expect(lastResult()).toMatchObject({ ok: true });
  });

  it("streams an .m4a of unknown codec as Aurral's FLAC copy on Android, in case it's ALAC", async () => {
    await connected();
    await act(async () => {
      fromWeb({
        type: "play_queue",
        tracks: [
          webTrack("81", { streamFormat: "m4a" }),
          webTrack("82", { streamFormat: "mp3" }),
        ],
      });
      await settle();
    });
    const urls = queue.addTracksToPlaylist.mock.calls[0][1].map((t) => t.url);
    expect(urls).toEqual([
      `${SERVER}/api/library/stream/30/81?${IS_ANDROID ? "format=flac&" : ""}token=${TOKEN}`,
      `${SERVER}/api/library/stream/30/82?token=${TOKEN}`,
    ]);
  });

  it("refuses a track on another host rather than fetch it", async () => {
    await connected();
    await act(async () => {
      fromWeb({
        type: "play_queue",
        tracks: [webTrack("81", { src: "https://elsewhere.example/81.mp3" })],
      });
      await settle();
    });
    expect(queue.addTracksToPlaylist).not.toHaveBeenCalled();
    expect(lastResult()).toMatchObject({ ok: false });
  });

  it("turns down a jump made against an older queue", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      fromWeb({ type: "skip_to", playbackIndex: 2, revision: 0 });
      await settle();
    });
    expect(lastResult()).toMatchObject({
      ok: false,
      error: "Queue changed on target device",
    });
    expect(engineControls.playSong).not.toHaveBeenCalled();
  });

  it("jumps to a track at the revision it last sent", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      await settle();
    });
    const states = sent<{ state: ConnectPlayerState }>("player_state");
    const { revision } = states[states.length - 1].state;
    await act(async () => {
      fromWeb({ type: "skip_to", playbackIndex: 2, revision });
      await settle();
    });
    expect(engineControls.playSong).toHaveBeenCalledWith("73", "playlist-1");
    expect(lastResult()).toMatchObject({ ok: true });
  });

  it("shuffles the web's Songs list from the tracks it sends", async () => {
    await connected();
    await act(async () => {
      // As the web's Shuffle Library sends it.
      fromWeb({
        type: "start_library_queue",
        spec: {
          sort: "newest",
          direction: "asc",
          nextOffset: 3,
          hasMore: false,
          partial: false,
        },
        label: "Library",
        shuffle: true,
        first: null,
        initialTracks: [webTrack("81"), webTrack("82"), webTrack("83")],
        startTrackId: null,
      });
      await settle();
    });
    expect([...enginePlaylist].sort()).toEqual(["81", "82", "83"]);
    expect(mockLibraryQueue).not.toHaveBeenCalled();
    expect(lastResult()).toMatchObject({ ok: true });
    const { result } = await renderHook(() => usePlayerModes());
    expect(result.current.shuffle).toBe(true);
  });

  it("asks Aurral for a list the web sent only part of", async () => {
    await connected();
    mockLibraryQueue
      .mockResolvedValueOnce({
        tracks: [libraryQueueTrack("91"), libraryQueueTrack("92")],
        hasMore: true,
      })
      .mockResolvedValueOnce({
        tracks: [libraryQueueTrack("93")],
        hasMore: false,
      });
    await act(async () => {
      fromWeb({
        type: "start_library_queue",
        spec: { favorite: true, sort: "newest", partial: true, hasMore: true },
        label: "Favorites",
        shuffle: false,
        first: null,
        initialTracks: [],
      });
      await settle();
    });
    expect(mockLibraryQueue).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ favorite: true, sort: "newest" }),
      { shuffle: false, offset: 0, exclude: undefined },
    );
    expect(mockLibraryQueue).toHaveBeenNthCalledWith(2, expect.anything(), {
      shuffle: false,
      offset: 100,
      exclude: undefined,
    });
    expect(enginePlaylist).toEqual(["91", "92", "93"]);
    expect(lastResult()).toMatchObject({ ok: true });
  });

  it("says its volume is set on the phone", async () => {
    await connected();
    await act(async () => {
      fromWeb({ type: "set_volume", volume: 0.2 });
      await settle();
    });
    expect(lastResult()).toMatchObject({ ok: false });
  });

  it("takes a moved queue where it was, playing, with its shuffle and repeat", async () => {
    await connected();
    const snapshot: ConnectTransferPayload = {
      queue: [webTrack("81"), webTrack("82"), webTrack("83")],
      playbackOrder: [2, 0, 1],
      currentIndex: 1,
      position: 42,
      isShuffleEnabled: true,
      repeatMode: "all",
      source: { type: "album", id: "30", label: "Dummy" },
      autoplay: true,
    };
    await act(async () => {
      fromWeb({ type: "transfer_in", snapshot });
      await settle();
    });
    expect(enginePlaylist).toEqual(["83", "81", "82"]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
    expect(engineControls.seek).toHaveBeenCalledWith(42);
    expect(engineControls.setRepeatMode).toHaveBeenCalledWith("Playlist");
    expect(engineControls.play).toHaveBeenCalled();
    expect(lastResult()).toMatchObject({ ok: true });
    const { result } = await renderHook(() => usePlayerModes());
    expect(result.current).toEqual({ shuffle: true, repeat: "all" });
  });

  it("repeats the song for a moved queue on a newer player's Smart Repeat", async () => {
    await connected();
    const snapshot = {
      queue: [webTrack("81"), webTrack("82")],
      playbackOrder: [0, 1],
      currentIndex: 0,
      position: 0,
      isShuffleEnabled: false,
      // Not in 3.4.0's protocol: nightly's web sends it.
      repeatMode: "smart",
      source: null,
      autoplay: true,
    } as unknown as ConnectTransferPayload;
    await act(async () => {
      fromWeb({ type: "transfer_in", snapshot });
      await settle();
    });
    expect(lastResult()).toMatchObject({ ok: true });
    expect(engineControls.setRepeatMode).toHaveBeenCalledWith("track");
    const { result } = await renderHook(() => usePlayerModes());
    expect(result.current.repeat).toBe("one");
  });

  it("hands its queue over, paused, without its session token", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[1], album);
      moveTo("72");
      engine.stateChange("playing", undefined);
      fromWeb({ type: "export_snapshot" });
      await settle();
    });
    expect(engineControls.pause).toHaveBeenCalled();
    const result = lastResult() as { snapshot: ConnectTransferPayload };
    expect(result).toMatchObject({ ok: true });
    expect(result.snapshot.queue.map((t) => t.id)).toEqual(["71", "72", "73"]);
    expect(result.snapshot.currentIndex).toBe(1);
    expect(result.snapshot.autoplay).toBe(true);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it("clears what's ahead and puts it back on undo", async () => {
    await connected();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      moveTo("71");
      fromWeb({ type: "clear_upcoming" }, "r-clear");
      await settle();
    });
    expect(enginePlaylist).toEqual(["71"]);
    const cleared = lastResult() as { undoToken: string; revision: number };
    expect(cleared).toMatchObject({ ok: true });
    await act(async () => {
      fromWeb({
        type: "undo_clear",
        undoToken: cleared.undoToken,
        expectedRevision: cleared.revision,
      });
      await settle();
    });
    expect(enginePlaylist).toEqual(["71", "72", "73"]);
    expect(lastResult()).toMatchObject({ ok: true });
  });

  it("merges a reorder of part of what's ahead into the rest", () => {
    expect(mergeReorderedUpcoming(["a", "b", "c", "d"], ["c", "a"])).toEqual([
      "c",
      "b",
      "a",
      "d",
    ]);
    expect(mergeReorderedUpcoming(["a"], ["z"])).toBeNull();
  });
});

describe("controlling another player", () => {
  async function controlling(state = webState()) {
    await connected();
    await act(async () => {
      await controlDevice(WEB);
      webSends(state);
      await settle();
    });
  }

  it("asks to follow the device and pauses the phone", async () => {
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      engine.stateChange("playing", undefined);
    });
    await connected();
    await act(async () => {
      await controlDevice(WEB);
    });
    expect(engineControls.pause).toHaveBeenCalled();
    expect(sent("player_attach")).toEqual([
      { type: "player_attach", targetClientId: WEB },
    ]);
  });

  it("keeps showing the phone's player until the device says what it plays", async () => {
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
    });
    await connected();
    const { result } = await renderHook(() => ({
      track: useCurrentTrack(),
      device: useControlledDevice(),
      busyId: useConnectDevices().busyId,
    }));
    await act(async () => {
      await controlDevice(WEB);
    });
    // No empty player in between: the phone's song, and the row turning.
    expect(result.current.track?.id).toBe("71");
    expect(result.current.device).toBeNull();
    expect(result.current.busyId).toBe(WEB);

    await act(async () => {
      webSends(webState());
    });
    expect(result.current.track?.id).toBe("82");
    expect(result.current.device?.name).toBe("Chrome on Mac");
    expect(result.current.busyId).toBeNull();
  });

  it("shows the device anyway when it's slow to say", async () => {
    await connected();
    jest.useFakeTimers();
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      busyId: useConnectDevices().busyId,
    }));
    await act(async () => {
      await controlDevice(WEB);
      await jest.advanceTimersByTimeAsync(3_000);
    });
    expect(result.current.device?.name).toBe("Chrome on Mac");
    expect(result.current.busyId).toBeNull();
  });

  it("keeps the last device on show until the next one says what it plays", async () => {
    const desk = webDevice({
      clientId: "client-desk",
      writerId: "Aurral desktop 0f0f",
      name: "Aurral on Mac",
      kind: "desktop",
    });
    await connected([phoneDevice(), webDevice(), desk]);
    await act(async () => {
      await controlDevice(WEB);
      webSends(webState());
    });
    const { result } = await renderHook(() => ({
      track: useCurrentTrack(),
      device: useControlledDevice(),
    }));
    await act(async () => {
      await controlDevice("client-desk");
    });
    expect(result.current.device?.name).toBe("Chrome on Mac");
    expect(result.current.track?.id).toBe("82");

    await act(async () => {
      webSends(
        webState({ currentTrack: webTrack("81"), currentIndex: 0 }),
        "client-desk",
      );
    });
    expect(result.current.device?.name).toBe("Aurral on Mac");
    expect(result.current.track?.id).toBe("81");
  });

  it("shows the device's song, queue and modes in the player", async () => {
    await controlling(webState({ isShuffleEnabled: true, repeatMode: "one" }));
    const { result } = await renderHook(() => ({
      track: useCurrentTrack(),
      state: usePlaybackState(),
      queue: useQueue(),
      modes: usePlayerModes(),
      device: useControlledDevice(),
    }));
    expect(result.current.track).toMatchObject({
      id: "82",
      title: "Roads 82",
      streamPath: "/library/stream/30/82",
      coverPath: "/api/library/albums/30/cover?v=487df8eaf3db",
      albumRef: "30",
      audioFormat: "FLAC",
    });
    expect(result.current.state).toBe("playing");
    expect(result.current.queue.items.map((item) => item.id)).toEqual([
      "81",
      "82",
      "83",
    ]);
    expect(result.current.queue.currentId).toBe("q82");
    expect(result.current.queue.album?.albumTitle).toBe("Dummy");
    expect(result.current.modes).toEqual({ shuffle: true, repeat: "one" });
    expect(result.current.device).toMatchObject({
      name: "Chrome on Mac",
      canSetVolume: true,
      volume: 0.5,
    });
  });

  it("ignores state from a device it doesn't control", async () => {
    await controlling();
    await act(async () => {
      webSends(webState({ currentTrack: webTrack("99") }), "client-other");
    });
    const { result } = await renderHook(() => useCurrentTrack());
    expect(result.current?.id).toBe("82");
  });

  it("sends the player's controls to the device, not the engine", async () => {
    await controlling();
    jest.clearAllMocks();
    await act(async () => {
      void togglePlayback();
      await settle();
    });
    expect(lastCommand()).toMatchObject({
      targetClientId: WEB,
      command: { type: "toggle_play_pause" },
    });
    expect(engineControls.pause).not.toHaveBeenCalled();
    expect(engineControls.play).not.toHaveBeenCalled();
    await act(async () => {
      answer();
      void seekTo(90);
      void setShuffle(true);
      await settle();
    });
    const types = sent<SentCommand>("player_command").map(
      ({ command }) => command,
    );
    expect(types).toEqual(
      expect.arrayContaining([
        { type: "seek", position: 90 },
        { type: "set_shuffle", enabled: true },
      ]),
    );
    expect(engineControls.seek).not.toHaveBeenCalled();
  });

  it("plays a tapped album on the device", async () => {
    await controlling();
    jest.clearAllMocks();
    let started: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      started = playAlbumFromTrack(okComputer, okComputer[1], album);
      await settle();
    });
    const { command } = lastCommand();
    expect(command).toMatchObject({
      type: "play_queue",
      startTrackId: "72",
      source: { type: "album", id: "12", label: "OK Computer" },
    });
    const tracks = (command as { tracks: ConnectTrack[] }).tracks;
    expect(tracks.map((t) => t.src)).toEqual([
      "/api/library/stream/12/71",
      "/api/library/stream/12/72",
      "/api/library/stream/12/73",
    ]);
    expect(JSON.stringify(command)).not.toContain(TOKEN);
    await act(async () => {
      answer();
      await settle();
    });
    await expect(started).resolves.toBe(true);
    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  it("sends as much of a long queue around the tapped song as fits", async () => {
    await controlling();
    const long = Array.from({ length: 1000 }, (_, index) => ({
      ...track(`${index + 1}`),
      trackName: "x".repeat(250),
    }));
    await act(async () => {
      void playAlbumFromTrack(long, long[499], album).catch(() => {});
      await settle();
    });
    const { command } = lastCommand();
    const tracks = (command as { tracks: ConnectTrack[] }).tracks;
    expect(tracks.length).toBeLessThan(1000);
    expect(tracks.map((t) => t.id)).toContain("500");
    // Some songs before it stay, for Previous.
    expect(tracks[0].id).not.toBe("500");
    expect(fitsAsCommand(WEB, command)).toBe(true);
  });

  describe("a song from a Songs list that has only partly loaded", () => {
    const songs: PlayerAlbumContext = {
      ...album,
      albumTitle: "Songs",
      albumRef: null,
      songList: { sort: "name", startId: "72", nextOffset: 2 },
    };
    const wholeList = { sort: "name", partial: true, hasMore: true };

    async function tapSong() {
      const items = okComputer.map((song) => toPlayerTrack(song, album)!);
      await act(async () => {
        void playQueueFrom(items, "72", songs).catch(() => {});
        await settle();
      });
      return lastCommand().command;
    }

    it("has a shuffled device draw the rest from the whole list", async () => {
      await controlling(webState({ isShuffleEnabled: true }));

      expect(await tapSong()).toEqual({
        type: "start_library_queue",
        spec: wholeList,
        label: "Songs",
        shuffle: true,
        first: expect.objectContaining({ id: "72" }),
      });
    });

    it("tells the device which list to draw from once it shuffles", async () => {
      await controlling();

      expect(await tapSong()).toMatchObject({
        type: "play_queue",
        startTrackId: "72",
        source: { label: "Songs", libraryQueue: wholeList },
      });
    });
  });

  it("turns the device's shuffle off for a play that asks for it", async () => {
    await controlling(webState({ isShuffleEnabled: true }));
    let started: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      started = playAlbumFromTrack(okComputer, okComputer[0], album, {
        shuffle: false,
      });
      await settle();
    });
    expect(lastCommand().command).toEqual({
      type: "set_shuffle",
      enabled: false,
    });
    await act(async () => {
      answer();
      await settle();
    });
    expect(lastCommand().command.type).toBe("play_queue");
    await act(async () => {
      answer();
      await settle();
    });
    await expect(started).resolves.toBe(true);
  });

  it("queues songs next on the device", async () => {
    await controlling();
    let count: Promise<number> = Promise.resolve(0);
    await act(async () => {
      count = playNextInQueue([okComputer[2]], album);
      await settle();
      answer();
      await settle();
    });
    expect(
      sent<SentCommand>("player_command").map(({ command }) => command.type),
    ).toContain("queue_next");
    await expect(count).resolves.toBe(1);
  });

  it("rejects a play the device turns down, for the caller to report", async () => {
    await controlling();
    let started: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      started = playAlbumFromTrack(okComputer, okComputer[0], album);
      started.catch(() => {});
      await settle();
      answer({ ok: false, error: "Nothing here can play" });
      await settle();
    });
    await expect(started).rejects.toThrow("Nothing here can play");
  });

  it("shows and sets the device's own Autoplay", async () => {
    await controlling(webState({ autoplayEnabled: false }));
    const { result } = await renderHook(() => useControlledAutoplay());
    expect(result.current).toBe(false);
    await act(async () => {
      void setAutoplay(true);
      await settle();
    });
    expect(lastCommand().command).toEqual({
      type: "set_autoplay",
      enabled: true,
    });
  });

  it("removes a queued song by the device's own entry id", async () => {
    await controlling();
    await act(async () => {
      void removeFromQueue(["q83"]);
      await settle();
    });
    expect(lastCommand().command).toEqual({
      type: "remove_entry",
      entryId: "q83",
    });
  });

  it("plays a clip on the device by its own id", async () => {
    await controlling();
    await act(async () => {
      void playItem({
        id: "clip-9",
        title: "Glory Box",
        artist: "Portishead",
        album: "",
        duration: 30,
        url: `${SERVER}/api/deezer/preview/9?token=${TOKEN}`,
        artwork: null,
      });
      await settle();
    });
    expect(lastCommand().command).toMatchObject({
      type: "play_queue",
      startTrackId: "clip-9",
      tracks: [
        {
          entryId: "clip-9",
          src: "/api/deezer/preview/9",
          isPreview: true,
        },
      ],
    });
  });

  it("says when the device doesn't answer", async () => {
    await controlling();
    jest.useFakeTimers();
    await act(async () => {
      void togglePlayback();
      await jest.advanceTimersByTimeAsync(8_000);
    });
    expect(mockNotifyError).toHaveBeenCalledWith(
      "Couldn't reach Chrome on Mac",
    );
  });

  it("stops controlling as the phone itself starts playing", async () => {
    await controlling();
    await act(async () => {
      engine.stateChange("playing", undefined);
    });
    const { result } = await renderHook(() => useControlledDevice());
    expect(result.current).toBeNull();
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: null,
    });
  });

  it("plays the phone itself again once another player moves its music here", async () => {
    await controlling();
    await act(async () => {
      fromWeb({
        type: "transfer_in",
        snapshot: {
          queue: [webTrack("81"), webTrack("82")],
          playbackOrder: [0, 1],
          currentIndex: 1,
          position: 75,
          isShuffleEnabled: false,
          repeatMode: "off",
          source: { type: "album", id: "30", label: "Dummy" },
          // Paused there, so no play here ends the control by itself.
          autoplay: false,
        },
      });
      await settle();
    });
    expect(lastResult()).toMatchObject({ ok: true });
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      track: useCurrentTrack(),
    }));
    expect(result.current.device).toBeNull();
    expect(result.current.track?.id).toBe("82");
    expect(engineControls.play).not.toHaveBeenCalled();
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: null,
    });
  });

  it("leaves the device playing as it is", async () => {
    await controlling();
    await act(async () => {
      stopControlling();
    });
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      track: useCurrentTrack(),
    }));
    expect(result.current).toEqual({ device: null, track: null });
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: null,
    });
  });

  it("finds the device again under its lasting name after it reconnects", async () => {
    await controlling();
    await act(async () => {
      mockLive.push({
        channel: "player-connect",
        type: "player_detached",
        targetClientId: WEB,
        reason: "offline",
      });
    });
    const { result } = await renderHook(() => useControlledDevice());
    expect(result.current).toMatchObject({
      reconnecting: true,
      clientId: null,
    });
    await act(async () => {
      roster([phoneDevice(), webDevice({ clientId: "client-web-2" })]);
    });
    expect(result.current).toMatchObject({
      reconnecting: false,
      clientId: "client-web-2",
    });
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: "client-web-2",
    });
  });

  it("gives up on a device that doesn't come back", async () => {
    await controlling();
    jest.useFakeTimers();
    await act(async () => {
      mockLive.push({
        channel: "player-connect",
        type: "player_detached",
        targetClientId: WEB,
        reason: "offline",
      });
      roster([phoneDevice()]);
      await jest.advanceTimersByTimeAsync(15_000);
    });
    const { result } = await renderHook(() => useControlledDevice());
    expect(result.current).toBeNull();
    expect(mockNotifyError).toHaveBeenCalledWith(
      "Lost the connection to Chrome on Mac",
    );
  });

  it("moves the phone's music to an idle device, then controls it", async () => {
    await connected([phoneDevice(), webDevice({ hasQueue: false })]);
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[1], album);
      moveTo("72");
      engine.stateChange("playing", undefined);
    });
    let moved: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      moved = moveToDevice(WEB);
      await settle();
    });
    const { command } = lastCommand();
    expect(command.type).toBe("transfer_in");
    const snapshot = (command as { snapshot: ConnectTransferPayload }).snapshot;
    expect(snapshot.queue.map((t) => t.id)).toEqual(["71", "72", "73"]);
    // So the device can name the format, and name it back to the phone.
    expect(snapshot.queue[0].streamFormat).toBe("flac");
    expect(snapshot.autoplay).toBe(true);
    await act(async () => {
      answer();
      await settle();
    });
    await expect(moved).resolves.toBe(true);
    expect(queue.deletePlaylist).toHaveBeenCalled();
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: WEB,
    });
  });

  it("says where to tap when a browser won't start the music by itself", async () => {
    await connected([phoneDevice(), webDevice({ hasQueue: false })]);
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      engine.stateChange("playing", undefined);
    });
    const toast = jest.spyOn(Burnt, "toast").mockImplementation(() => {});
    await act(async () => {
      void moveToDevice(WEB);
      await settle();
      answer({ ok: true, autoplayBlocked: true });
      await settle();
    });
    expect(toast).toHaveBeenCalledWith({
      title: "Tap Play on Chrome on Mac to start the music",
      preset: "none",
    });
  });

  it("shows the moved queue at once, before the device says so", async () => {
    await connected([phoneDevice(), webDevice({ hasQueue: false })]);
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[1], album);
      moveTo("72");
      engine.stateChange("playing", undefined);
    });
    const { result } = await renderHook(() => ({
      track: useCurrentTrack(),
      state: usePlaybackState(),
      device: useControlledDevice(),
    }));
    await act(async () => {
      void moveToDevice(WEB);
      await settle();
      answer();
      await settle();
    });
    // The device hasn't said a word yet.
    expect(result.current.track?.id).toBe("72");
    expect(result.current.state).toBe("playing");
    expect(result.current.device?.name).toBe("Chrome on Mac");
    expect(queue.deletePlaylist).toHaveBeenCalled();

    // Its queue revision is the device's to say.
    await act(async () => {
      void playQueueItem("73");
      await settle();
    });
    expect(lastCommand().command).toEqual({
      type: "skip_to",
      playbackIndex: 2,
    });
  });

  it("keeps the phone's music when the device turns the move down", async () => {
    await connected([phoneDevice(), webDevice({ hasQueue: false })]);
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
      engine.stateChange("playing", undefined);
    });
    let moved: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      moved = moveToDevice(WEB);
      await settle();
      answer({ ok: false, error: "Queue is too large" });
      await settle();
    });
    await expect(moved).resolves.toBe(false);
    expect(queue.deletePlaylist).not.toHaveBeenCalled();
    expect(mockNotifyError).toHaveBeenCalledWith(
      "Couldn't move playback to Chrome on Mac",
    );
    const { result } = await renderHook(() => useControlledDevice());
    expect(result.current).toBeNull();
  });

  it("shows the device until the phone's player is ready, not the phone's old queue", async () => {
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
    });
    await controlling();
    const shownAsItLoads: (string | null)[] = [];
    queue.loadPlaylist.mockImplementation(() => {
      shownAsItLoads.push(controlledDevice()?.name ?? null);
      return Promise.resolve();
    });
    await act(async () => {
      void playHere();
      await settle();
      answer({
        ok: true,
        snapshot: {
          queue: [webTrack("81"), webTrack("82")],
          playbackOrder: [0, 1],
          currentIndex: 1,
          position: 75,
          isShuffleEnabled: false,
          repeatMode: "off",
          source: { type: "album", id: "30", label: "Dummy" },
          autoplay: false,
        },
      });
      await settle();
    });
    expect(shownAsItLoads).toEqual(["Chrome on Mac"]);
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      track: useCurrentTrack(),
    }));
    expect(result.current.device).toBeNull();
    expect(result.current.track?.id).toBe("82");
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: null,
    });
  });

  it("brings the device's music to the phone, where it was", async () => {
    await controlling();
    let pulled: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      pulled = playHere();
      await settle();
    });
    expect(lastCommand().command).toEqual({ type: "export_snapshot" });
    await act(async () => {
      answer({
        ok: true,
        snapshot: {
          queue: [webTrack("81"), webTrack("82")],
          playbackOrder: [0, 1],
          currentIndex: 1,
          position: 75,
          isShuffleEnabled: false,
          repeatMode: "off",
          source: { type: "album", id: "30", label: "Dummy" },
          autoplay: true,
        },
      });
      await settle();
    });
    await expect(pulled).resolves.toBe(true);
    expect(enginePlaylist).toEqual(["81", "82"]);
    expect(engineControls.seek).toHaveBeenCalledWith(75);
    expect(engineControls.play).toHaveBeenCalled();
    const { result } = await renderHook(() => useControlledDevice());
    expect(result.current).toBeNull();
  });
});

describe("moving another player's music here", () => {
  const snapshot = (
    overrides: Partial<ConnectTransferPayload> = {},
  ): ConnectTransferPayload => ({
    queue: [webTrack("81"), webTrack("82"), webTrack("83")],
    playbackOrder: [0, 1, 2],
    currentIndex: 1,
    position: 75,
    isShuffleEnabled: false,
    repeatMode: "off",
    source: { type: "album", id: "30", label: "Dummy" },
    autoplay: true,
    ...overrides,
  });

  it("pauses the device and plays its queue here from where it was", async () => {
    await connected();
    let moved: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      moved = moveHere(WEB);
      await settle();
    });
    expect(lastCommand()).toMatchObject({
      targetClientId: WEB,
      command: { type: "export_snapshot" },
    });
    await act(async () => {
      answer({ ok: true, snapshot: snapshot() });
      await settle();
    });
    await expect(moved).resolves.toBe(true);
    expect(enginePlaylist).toEqual(["81", "82", "83"]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
    expect(engineControls.seek).toHaveBeenCalledWith(75);
    expect(engineControls.play).toHaveBeenCalled();
    // The device keeps its queue, paused, and nothing controls it.
    expect(sent<SentCommand>("player_command")).toHaveLength(1);
    expect(sent("player_attach")).toEqual([]);
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      track: useCurrentTrack(),
    }));
    expect(result.current.device).toBeNull();
    expect(result.current.track?.id).toBe("82");
  });

  it("shows the move under way on the device's row", async () => {
    await connected();
    const { result } = await renderHook(() => useConnectDevices());
    await act(async () => {
      void moveHere(WEB);
      await settle();
    });
    expect(result.current.busyId).toBe(WEB);
    await act(async () => {
      answer({ ok: true, snapshot: snapshot() });
      await settle();
    });
    expect(result.current.busyId).toBeNull();
  });

  it("lets the device play on when its queue never arrives", async () => {
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
    });
    await connected();
    let moved: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      moved = moveHere(WEB);
      await settle();
      answer({ ok: false, error: "Device did not respond" });
      await settle();
    });
    await expect(moved).resolves.toBe(false);
    expect(mockNotifyError).toHaveBeenCalledWith(
      "Couldn't reach Chrome on Mac",
    );
    expect(lastCommand()).toMatchObject({
      targetClientId: WEB,
      command: { type: "play" },
    });
    // The phone's own queue stays.
    expect(enginePlaylist).toEqual(["71", "72", "73"]);
  });

  it("says so when the device has nothing queued", async () => {
    await connected();
    let moved: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      moved = moveHere(WEB);
      await settle();
      answer({ ok: true });
      await settle();
    });
    await expect(moved).resolves.toBe(false);
    expect(mockNotifyError).toHaveBeenCalledWith(
      "Nothing is queued on Chrome on Mac",
    );
  });

  it("stops controlling another device once the music is here", async () => {
    const mac = webDevice({
      clientId: "client-mac",
      writerId: "Aurral desktop 0f0f",
      name: "Aurral on Mac",
      kind: "desktop",
    });
    await connected([phoneDevice(), webDevice(), mac]);
    await act(async () => {
      await controlDevice(WEB);
      webSends(webState());
      await settle();
    });
    await act(async () => {
      void moveHere("client-mac");
      await settle();
    });
    expect(lastCommand()).toMatchObject({
      targetClientId: "client-mac",
      command: { type: "export_snapshot" },
    });
    await act(async () => {
      answer({ ok: true, snapshot: snapshot({ autoplay: false }) });
      await settle();
    });
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      track: useCurrentTrack(),
    }));
    expect(result.current.device).toBeNull();
    expect(result.current.track?.id).toBe("82");
    expect(sent("player_attach").pop()).toEqual({
      type: "player_attach",
      targetClientId: null,
    });
  });
});

describe("leaving the account", () => {
  it("forgets the device it controlled and plays here again", async () => {
    await connected();
    await act(async () => {
      await controlDevice(WEB);
      webSends(webState());
      stop();
    });
    const { result } = await renderHook(() => ({
      device: useControlledDevice(),
      devices: useConnectDevices(),
    }));
    expect(result.current.device).toBeNull();
    expect(result.current.devices.devices).toEqual([]);
    expect(mockLive.channels()).not.toContain("player-connect");
    // The player's controls are the phone's again.
    jest.clearAllMocks();
    await act(async () => {
      await playAlbumFromTrack(okComputer, okComputer[0], album);
    });
    expect(queue.createPlaylist).toHaveBeenCalled();
    expect(sent("player_command")).toEqual([]);
  });

  it("drops commands still waiting when the socket goes", async () => {
    await connected();
    await act(async () => {
      await controlDevice(WEB);
      webSends(webState());
    });
    let started: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      started = playAlbumFromTrack(okComputer, okComputer[0], album);
      started.catch(() => {});
      await settle();
      mockLive.setConnected(false);
      await settle();
    });
    await expect(started).rejects.toThrow("Connection lost");
  });
});
