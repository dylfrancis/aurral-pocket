jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock("@/lib/api/play-events", () => ({
  recordPlayEvent: jest.fn(),
  sendNowPlaying: jest.fn(),
}));

jest.mock("@/lib/player/player", () => ({
  onPlaybackStateChange: jest.fn(() => () => {}),
  onProgress: jest.fn(() => () => {}),
  onTrackStarted: jest.fn(() => () => {}),
}));

const mockNetworkListeners = new Set<(offline: boolean) => void>();
jest.mock("@/lib/offline/network", () => ({
  onNetworkChange: (listener: (offline: boolean) => void) => {
    mockNetworkListeners.add(listener);
    return () => mockNetworkListeners.delete(listener);
  },
}));

const mockTailnetListeners = new Set<() => void>();
jest.mock("@/lib/tailscale", () => ({
  onBackOnTailnet: (listener: () => void) => {
    mockTailnetListeners.add(listener);
    return () => mockTailnetListeners.delete(listener);
  },
}));

import { AppState, type AppStateStatus } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setActiveScope } from "@/lib/account-scope";
import { ApiError } from "@/lib/api/client";
import { recordPlayEvent, sendNowPlaying } from "@/lib/api/play-events";
import { forgetPlayHistory, startPlayHistory } from "@/lib/player/play-history";
import {
  onPlaybackStateChange,
  onProgress,
  onTrackStarted,
} from "@/lib/player/player";
import type { PlaybackProgress, PlaybackState } from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";

const mockRecord = recordPlayEvent as jest.Mock;
const mockNowPlaying = sendNowPlaying as jest.Mock;
const mockAsyncStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;
const OUTBOX_KEY = "play_event_outbox";

const ACCOUNT_A = 1;
const ACCOUNT_B = 2;

/** The outbox as storage holds it, so a test can seed it and read it back. */
let stored: string | null = null;

function track(overrides: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id: "77",
    title: "Everything In Its Right Place",
    artist: "Radiohead",
    album: "Kid A",
    duration: 0,
    url: "https://test.example/api/library/stream/12/77",
    artwork: null,
    streamPath: "/library/stream/12/77",
    coverPath: null,
    trackMbid: "track-mb-1",
    artistMbid: "artist-mb-1",
    albumMbid: "album-mb-1",
    favorite: null,
    ...overrides,
  };
}

/** Torn down between tests, so no run's progress reaches the next. */
let stopCurrent: (() => void) | null = null;

/**
 * Start reporting for an account and play the part of the player that drives
 * it. Starting again stops the previous account's reporting, as the app does
 * when the account changes.
 */
function start(userId = ACCOUNT_A) {
  stopCurrent?.();
  stopCurrent = startPlayHistory(userId);
  const progress = (onProgress as jest.Mock).mock.lastCall[0] as (
    value: PlaybackProgress,
  ) => void;
  const started = (onTrackStarted as jest.Mock).mock.lastCall[0] as (
    value: PlayerTrack,
  ) => void;
  const changeState = (onPlaybackStateChange as jest.Mock).mock.lastCall[0] as (
    value: PlaybackState,
  ) => void;

  /** One progress report a second, from one position to another. */
  function listen(
    from: number,
    to: number,
    { playing = track(), duration = 200 } = {},
  ): void {
    for (let position = from; position <= to; position += 1) {
      progress({ track: playing, position, duration, seeked: false });
    }
  }

  /** The report that follows a seek. */
  function seek(position: number): void {
    progress({ track: track(), position, duration: 200, seeked: true });
  }

  return { started, progress, listen, seek, changeState };
}

/** Let the module's write-and-send chain run to its end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function outbox(): { trackId: string; userId?: number }[] {
  return stored === null ? [] : JSON.parse(stored);
}

function sentTrackIds(): string[] {
  return mockRecord.mock.calls.map(([event]) => event.trackId);
}

const appStateListeners = new Set<(state: AppStateStatus) => void>();

function changeConnection(offline: boolean): void {
  mockNetworkListeners.forEach((listener) => listener(offline));
}

function returnToForeground(): void {
  appStateListeners.forEach((listener) => listener("background"));
  appStateListeners.forEach((listener) => listener("active"));
}

beforeEach(() => {
  jest.clearAllMocks();
  stored = null;
  mockAsyncStorage.getItem.mockImplementation(async (key) =>
    key === OUTBOX_KEY ? stored : null,
  );
  mockAsyncStorage.setItem.mockImplementation(async (key, value) => {
    if (key === OUTBOX_KEY) stored = value;
  });
  mockAsyncStorage.removeItem.mockImplementation(async (key) => {
    if (key === OUTBOX_KEY) stored = null;
  });
  mockRecord.mockResolvedValue(null);
  mockNowPlaying.mockResolvedValue(undefined);
  jest.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, listener) => {
      appStateListeners.add(listener);
      return { remove: () => appStateListeners.delete(listener) };
    });
});

afterEach(() => {
  stopCurrent?.();
  stopCurrent = null;
  jest.restoreAllMocks();
});

describe("startPlayHistory", () => {
  it("reports what played once the listener reaches the threshold", async () => {
    const { listen } = start();

    listen(0, 126, { duration: 251.2 });
    await settle();

    expect(mockRecord).toHaveBeenCalledWith({
      trackId: "77",
      title: "Everything In Its Right Place",
      artist: "Radiohead",
      album: "Kid A",
      artistMbid: "artist-mb-1",
      albumMbid: "album-mb-1",
      trackMbid: "track-mb-1",
      durationMs: 251_200,
      playedAt: 1_800_000_000_000,
      source: "pocket",
    });
    expect(outbox()).toEqual([]);
  });

  it("says what is playing once the track starts playing", async () => {
    const { listen } = start();

    listen(0, 60, { duration: 251.2 });
    await settle();

    expect(mockNowPlaying).toHaveBeenCalledTimes(1);
    expect(mockNowPlaying).toHaveBeenCalledWith({
      trackId: "77",
      title: "Everything In Its Right Place",
      artist: "Radiohead",
      album: "Kid A",
      artistMbid: "artist-mb-1",
      albumMbid: "album-mb-1",
      trackMbid: "track-mb-1",
      durationMs: 251_200,
      streamPath: "/library/stream/12/77",
    });
  });

  // The engine learns a track's length from the stream.
  it("waits for the length before saying what is playing", async () => {
    const { listen } = start();

    listen(0, 3, { duration: 0 });
    await settle();
    expect(mockNowPlaying).not.toHaveBeenCalled();

    listen(4, 4, { duration: 200 });
    await settle();
    expect(mockNowPlaying).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: 200_000 }),
    );
  });

  it("says what is playing without a length after 10 seconds", async () => {
    const { listen } = start();

    listen(0, 9, { duration: 0 });
    await settle();
    expect(mockNowPlaying).not.toHaveBeenCalled();

    listen(10, 60, { duration: 0 });
    await settle();
    expect(mockNowPlaying).toHaveBeenCalledTimes(1);
    expect(mockNowPlaying).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: null }),
    );
  });

  it("sends only the newest now playing once a slow one answers", async () => {
    let answerFirst = () => {};
    mockNowPlaying.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answerFirst = resolve)),
    );
    const { listen, started } = start();

    listen(0, 5);
    for (const id of ["78", "79"]) {
      started(track({ id }));
      listen(0, 5, { playing: track({ id }) });
    }
    await settle();
    expect(mockNowPlaying).toHaveBeenCalledTimes(1);

    answerFirst();
    await settle();
    expect(mockNowPlaying.mock.calls.map(([sent]) => sent.trackId)).toEqual([
      "77",
      "79",
    ]);
  });

  it("drops a waiting now playing once another account signs in", async () => {
    let answerFirst = () => {};
    mockNowPlaying.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answerFirst = resolve)),
    );
    const { listen, started } = start(ACCOUNT_A);

    listen(0, 5);
    started(track({ id: "78" }));
    listen(0, 5, { playing: track({ id: "78" }) });
    start(ACCOUNT_B);
    answerFirst();
    await settle();

    expect(mockNowPlaying.mock.calls.map(([sent]) => sent.trackId)).toEqual([
      "77",
    ]);
  });

  // The server keeps now playing for one track length, which a pause can outlast.
  it("says what is playing again when it plays on after a pause", async () => {
    const { listen, changeState } = start();

    listen(0, 30);
    changeState("paused");
    await settle();
    expect(mockNowPlaying).toHaveBeenCalledTimes(1);

    changeState("playing");
    listen(31, 40);
    await settle();
    expect(mockNowPlaying).toHaveBeenCalledTimes(2);
    expect(mockNowPlaying).toHaveBeenLastCalledWith(
      expect.objectContaining({ trackId: "77", durationMs: 200_000 }),
    );
  });

  it("adds up the listening on either side of a pause", async () => {
    const { listen, changeState } = start();

    listen(0, 60);
    changeState("paused");
    changeState("playing");
    listen(61, 99);
    await settle();
    expect(mockRecord).not.toHaveBeenCalled();

    listen(100, 100);
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(1);
  });

  // A restored queue loads its track paused, and the web player also waits
  // for the first play.
  it("says nothing for a track that loads without playing", async () => {
    const { started, progress } = start();

    started(track());
    progress({ track: track(), position: 0, duration: 200, seeked: false });
    progress({ track: track(), position: 0, duration: 200, seeked: false });
    await settle();

    expect(mockNowPlaying).not.toHaveBeenCalled();
  });

  it("drops a now playing that did not send", async () => {
    mockNowPlaying.mockRejectedValue(new ApiError(0, "Network request failed"));
    const { listen } = start();

    listen(0, 100);
    await settle();

    expect(mockNowPlaying).toHaveBeenCalledTimes(1);
    expect(sentTrackIds()).toEqual(["77"]);
    expect(outbox()).toEqual([]);
  });

  it.each([
    { duration: 200, threshold: 100 },
    { duration: 600, threshold: 240 },
    { duration: 31, threshold: 16 },
  ])(
    "reports a $duration-second track at $threshold seconds, and only then",
    async ({ duration, threshold }) => {
      const { listen } = start();

      listen(0, threshold - 1, { duration });
      await settle();
      expect(mockRecord).not.toHaveBeenCalled();

      listen(threshold, threshold, { duration });
      await settle();
      expect(mockRecord).toHaveBeenCalledTimes(1);

      listen(threshold + 1, duration, { duration });
      await settle();
      expect(mockRecord).toHaveBeenCalledTimes(1);
    },
  );

  it.each([30, 12])("never reports a %d-second track", async (duration) => {
    const { listen } = start();

    listen(0, duration, { duration });
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("ignores a review's sound, which has no stream of Aurral's", async () => {
    const { listen } = start();

    listen(0, 200, { playing: track({ streamPath: null }) });
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
    expect(mockNowPlaying).not.toHaveBeenCalled();
  });

  it.each([
    { heard: "played whole", clip: {}, plays: ["77"] },
    { heard: "only as a clip", clip: { isClip: true as const }, plays: [] },
  ])(
    "for a song the Library doesn't have, $heard, reports $plays and no now playing",
    async ({ clip, plays }) => {
      const { listen } = start();

      listen(0, 200, {
        playing: track({ streamPath: null, isPreview: true, ...clip }),
      });
      await settle();

      expect(sentTrackIds()).toEqual(plays);
      expect(mockNowPlaying).not.toHaveBeenCalled();
    },
  );

  it("ignores a track from a playlist that opted out", async () => {
    const { listen } = start();

    listen(0, 200, { playing: track({ recordHistory: false }) });
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
    expect(mockNowPlaying).not.toHaveBeenCalled();
  });

  it("does not count a seek past the threshold as listening", async () => {
    const { listen, seek } = start();

    listen(0, 10);
    seek(150);
    listen(151, 200);
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("does not count a run of short seeks as listening", async () => {
    const { seek } = start();

    for (let position = 5; position < 200; position += 5) seek(position);
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("does not count a jump the engine did not flag as a seek", async () => {
    const { listen } = start();

    listen(0, 10);
    listen(150, 200);
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("adds up the listening on either side of a seek", async () => {
    const { listen, seek } = start();

    listen(0, 60);
    seek(150);
    listen(151, 190);
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(1);
  });

  // The web player treats a seek back as more of the same play, not a new one.
  it("keeps a seek back to the start within the same play", async () => {
    const { listen, seek } = start();

    listen(0, 60);
    seek(0);
    listen(1, 150);
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(1);
  });

  // The engine learns a track's length from the stream, so listening has to
  // count from before the length arrives.
  it("counts listening from before the engine knows the length", async () => {
    const { listen } = start();

    listen(0, 120, { duration: 0 });
    await settle();
    expect(mockRecord).not.toHaveBeenCalled();

    listen(121, 121);
    await settle();
    expect(mockRecord).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: 200_000 }),
    );
  });

  it("starts counting afresh when the next track starts", async () => {
    const { listen, started } = start();

    listen(0, 90);
    started(track({ id: "78" }));
    listen(0, 90, { playing: track({ id: "78" }) });
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  // The next track's first report can arrive before its track change.
  it("does not measure a skipped track against the next one's length", async () => {
    const { listen, progress } = start();

    listen(0, 60, { duration: 300 });
    progress({ track: track(), position: 0.5, duration: 100, seeked: false });
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("reports a track played twice in a row as two plays", async () => {
    const { listen, started } = start();

    listen(0, 200);
    started(track());
    listen(0, 200);
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(2);
    expect(mockNowPlaying).toHaveBeenCalledTimes(2);
  });

  it("keeps a play the server never received", async () => {
    mockRecord.mockRejectedValue(new ApiError(0, "Network request failed"));
    const { listen } = start();

    listen(0, 100);
    await settle();

    expect(outbox()).toEqual([
      expect.objectContaining({ trackId: "77", userId: ACCOUNT_A }),
    ]);
  });

  // A payload the server refuses on its merits never becomes acceptable, and
  // holding it would block every later play behind it.
  it("drops a play the server rejected", async () => {
    mockRecord.mockRejectedValue(new ApiError(400, "trackId is required"));
    const { listen } = start();

    listen(0, 100);
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(outbox()).toEqual([]);
  });

  it("keeps a play refused for an expired session", async () => {
    mockRecord.mockRejectedValue(new ApiError(401, "Session expired"));
    const { listen } = start();

    listen(0, 100);
    await settle();

    expect(outbox()).toEqual([expect.objectContaining({ trackId: "77" })]);
  });

  it("sends a play held offline once the connection comes back", async () => {
    mockRecord.mockRejectedValueOnce(new ApiError(0, "Network request failed"));
    const { listen } = start();
    listen(0, 100);
    await settle();

    changeConnection(true);
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(1);

    changeConnection(false);
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(2);
    expect(outbox()).toEqual([]);
  });

  // iOS can suspend the app once the music stops, so it can miss the
  // connection coming back.
  it("sends a play held offline when the app returns to the foreground", async () => {
    mockRecord.mockRejectedValueOnce(new ApiError(0, "Network request failed"));
    const { listen } = start();
    listen(0, 100);
    await settle();

    returnToForeground();
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(2);
    expect(outbox()).toEqual([]);
  });

  // The gateway answers 502 while Tailscale needs signing in again, though the
  // phone is online the whole time.
  it("sends a play held off the tailnet once it is back on", async () => {
    mockRecord.mockRejectedValueOnce(
      new ApiError(502, "Tailscale needs signing in"),
    );
    const { listen } = start();
    listen(0, 100);
    await settle();

    mockTailnetListeners.forEach((listener) => listener());
    await settle();

    expect(mockRecord).toHaveBeenCalledTimes(2);
    expect(outbox()).toEqual([]);
  });

  it("sends what the last run held over, oldest first", async () => {
    stored = JSON.stringify([
      { ...held("1", ACCOUNT_A), playedAt: 1 },
      { ...held("2", ACCOUNT_A), playedAt: 2 },
    ]);

    start();
    await settle();

    expect(sentTrackIds()).toEqual(["1", "2"]);
    expect(outbox()).toEqual([]);
  });

  it("stops at the first play the server would not take", async () => {
    stored = JSON.stringify([held("1", ACCOUNT_A), held("2", ACCOUNT_A)]);
    mockRecord
      .mockResolvedValueOnce(null)
      .mockRejectedValue(new ApiError(0, "Network request failed"));

    start();
    await settle();

    expect(outbox()).toEqual([expect.objectContaining({ trackId: "2" })]);
  });

  it("keeps a play for its account until that account signs back in", async () => {
    stored = JSON.stringify([
      held("1", ACCOUNT_B),
      held("2", ACCOUNT_A),
      held("3", ACCOUNT_B),
    ]);

    start(ACCOUNT_B);
    await settle();

    expect(sentTrackIds()).toEqual(["1", "3"]);
    expect(outbox()).toEqual([held("2", ACCOUNT_A)]);

    start(ACCOUNT_A);
    await settle();

    expect(sentTrackIds()).toEqual(["1", "3", "2"]);
    expect(outbox()).toEqual([]);
  });

  it("stops sending an account's plays once another account signs in", async () => {
    stored = JSON.stringify([held("1", ACCOUNT_A), held("2", ACCOUNT_A)]);
    let finishFirstSend: () => void = () => {};
    mockRecord.mockImplementationOnce(
      () => new Promise((resolve) => (finishFirstSend = () => resolve(null))),
    );

    start(ACCOUNT_A);
    await settle();
    start(ACCOUNT_B);
    finishFirstSend();
    await settle();

    expect(sentTrackIds()).toEqual(["1"]);
    expect(outbox()).toEqual([held("2", ACCOUNT_A)]);
  });

  it("keeps a server's plays from the same user id on another server", async () => {
    stored = JSON.stringify([held("1", ACCOUNT_A), held("2", ACCOUNT_A)]);
    let finishFirstSend: () => void = () => {};
    mockRecord.mockImplementationOnce(
      () => new Promise((resolve) => (finishFirstSend = () => resolve(null))),
    );
    start(ACCOUNT_A);
    await settle();

    setActiveScope({ accountId: "2", serverId: "2" });
    try {
      start(ACCOUNT_A);
      finishFirstSend();
      await settle();

      expect(sentTrackIds()).toEqual(["1"]);
      expect(outbox()).toEqual([held("2", ACCOUNT_A)]);
    } finally {
      setActiveScope({ accountId: "1", serverId: "1" });
    }
  });

  it("sends a play saved without an account with whoever signs in", async () => {
    stored = JSON.stringify([held("1")]);

    start(ACCOUNT_B);
    await settle();

    expect(sentTrackIds()).toEqual(["1"]);
    expect(outbox()).toEqual([]);
  });

  it("keeps each account's newest 100 plays", async () => {
    const backlog = (userId: number, prefix: string) =>
      Array.from({ length: 100 }, (_, index) =>
        held(`${prefix}${index}`, userId),
      );
    stored = JSON.stringify([
      ...backlog(ACCOUNT_A, "a"),
      ...backlog(ACCOUNT_B, "b"),
    ]);
    mockRecord.mockRejectedValue(new ApiError(0, "Network request failed"));
    const { listen } = start(ACCOUNT_B);

    listen(0, 100);
    await settle();

    const kept = (userId: number) =>
      outbox()
        .filter((play) => play.userId === userId)
        .map((play) => play.trackId);
    expect(kept(ACCOUNT_A)).toEqual(
      backlog(ACCOUNT_A, "a").map((play) => play.trackId),
    );
    expect(kept(ACCOUNT_B)).toEqual([
      ...backlog(ACCOUNT_B, "b")
        .slice(1)
        .map((play) => play.trackId),
      "77",
    ]);
  });

  it("discards a stored outbox that is not readable", async () => {
    stored = "{ not json";

    start();
    await settle();

    expect(mockRecord).not.toHaveBeenCalled();
  });

  // Siri can start reporting before the app's screens do, and the screens
  // start it again.
  it("reports a play once when started again without a stop", async () => {
    const listeners = new Set<(value: PlaybackProgress) => void>();
    const subscribe = (listener: (value: PlaybackProgress) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    (onProgress as jest.Mock)
      .mockImplementationOnce(subscribe)
      .mockImplementationOnce(subscribe);
    const stopReplaced = startPlayHistory(ACCOUNT_A);
    stopCurrent = startPlayHistory(ACCOUNT_A);

    for (let position = 0; position <= 100; position += 1) {
      listeners.forEach((listener) =>
        listener({ track: track(), position, duration: 200, seeked: false }),
      );
    }
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(1);

    // The replaced start's owner stopping late leaves the new one reporting.
    stopReplaced();
    expect(listeners.size).toBe(1);
  });

  it("stops reporting once the listeners are removed", () => {
    const stopProgress = jest.fn();
    const stopStarted = jest.fn();
    const stopState = jest.fn();
    (onProgress as jest.Mock).mockReturnValueOnce(stopProgress);
    (onTrackStarted as jest.Mock).mockReturnValueOnce(stopStarted);
    (onPlaybackStateChange as jest.Mock).mockReturnValueOnce(stopState);

    startPlayHistory(ACCOUNT_A)();

    expect(stopProgress).toHaveBeenCalled();
    expect(stopStarted).toHaveBeenCalled();
    expect(stopState).toHaveBeenCalled();
    expect(mockNetworkListeners.size).toBe(0);
    expect(appStateListeners.size).toBe(0);
    expect(mockTailnetListeners.size).toBe(0);
  });
});

describe("forgetPlayHistory", () => {
  it("drops every account's unsent plays", async () => {
    stored = JSON.stringify([held("1", ACCOUNT_A), held("2", ACCOUNT_B)]);

    await forgetPlayHistory();

    expect(stored).toBeNull();
  });
});

/** A waiting play. Leave out the account for one an older version saved. */
function held(trackId: string, userId?: number) {
  return {
    ...(userId === undefined ? {} : { userId }),
    trackId,
    title: "Held",
    artist: "Radiohead",
    album: null,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    durationMs: null,
    playedAt: 1_800_000_000_000,
    source: "pocket",
  };
}
