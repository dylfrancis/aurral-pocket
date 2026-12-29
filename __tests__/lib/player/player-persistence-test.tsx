jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// The restore tests load the facade again, which re-runs every mock factory
// too. The doubles are held outside their factories so both the test and the
// facade under test keep watching the same ones.
const mockStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};
jest.mock("@react-native-async-storage/async-storage", () => mockStorage);

const mockFetch = jest.fn();
jest.mock("expo/fetch", () => ({ fetch: mockFetch }));

// What's saved on the phone, and whether there's a connection.
const mockPhone = { saved: new Map<string, string>(), offline: false };
jest.mock("@/lib/offline/saved-library", () => ({
  savedFilePath: (id: string) => mockPhone.saved.get(id) ?? null,
  savedLoudness: () => undefined,
  canPlayNow: (id: string) => !mockPhone.offline || mockPhone.saved.has(id),
  savedLibraryReady: () => Promise.resolve(),
  savedTranscode: () => undefined,
  savedCopyQuality: () => undefined,
  isSavedFilePath: (id: string, path: string) =>
    mockPhone.saved.get(id) === path,
  onSavedFilesChange: () => () => {},
  setPlayingTrack: () => {},
}));
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockPhone.offline,
  networkKnown: () => Promise.resolve(),
  onNetworkChange: () => () => {},
  isMetered: () => false,
  onMeteredChange: () => () => {},
}));

const mockEngine =
  require("react-native-nitro-player/mock") as typeof import("react-native-nitro-player/mock");
const { PlayerQueue: mockQueue, TrackPlayer: mockPlayer } = mockEngine;
jest.mock("react-native-nitro-player", () => mockEngine);

const mockManager = {
  subscribeToTrackChange: jest.fn(() => () => {}),
  subscribeToPlaybackState: jest.fn(() => () => {}),
  subscribeToPlaybackProgressChange: jest.fn(() => () => {}),
  subscribeToSeek: jest.fn(() => () => {}),
  subscribeToNotificationButtonPress: jest.fn(() => () => {}),
};
jest.mock("react-native-nitro-player/src/hooks/callbackManager", () => ({
  callbackManager: mockManager,
}));

import { renderHook } from "@testing-library/react-native";
import { IS_IOS } from "@/constants/platform";
import type { Track } from "@/lib/types/library";

// Required, not imported: an import hoists above the doubles above, and the
// factories that close over them would hand the facade undefined.
const { setAuthToken, setBaseUrl } =
  require("@/lib/api/client") as typeof import("@/lib/api/client");
const facade =
  require("@/lib/player/player") as typeof import("@/lib/player/player");

type Facade = typeof facade;

const QUEUE_KEY = "playback_queue";
const POSITION_KEY = "playback_position";
const STREAM_ROOT = "https://test.example/api";

const album = {
  albumTitle: "Kid A",
  artistName: "Radiohead",
  coverPath: null,
  artworkUrl: "https://art.example/kid-a.jpg",
  albumMbid: "album-mb-1",
  artistMbid: "artist-mb-1",
};

function track(id: string, name: string): Track {
  return {
    id,
    mbid: `mb-${id}`,
    trackName: name,
    title: name,
    trackNumber: Number(id),
    hasFile: true,
    size: 9_000_000,
    quality: "FLAC",
    streamPath: `/library/stream/12/${id}`,
    streamFormat: "flac",
    available: true,
  };
}

const albumTracks = [
  track("71", "Everything In Its Right Place"),
  track("72", "Kid A"),
  track("73", "The National Anthem"),
];

function savedRecord(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    version: 1,
    items: albumTracks.map((item) => ({
      id: item.id,
      title: item.trackName,
      artist: "Radiohead",
      album: "Kid A",
      artwork: album.artworkUrl,
      streamPath: item.streamPath,
      coverPath: null,
    })),
    originalIds: ["71", "72", "73"],
    currentId: "72",
    positionSeconds: 96,
    durationSeconds: 214,
    album,
    shuffle: false,
    repeat: "off",
    ...overrides,
  });
}

/** The ids from `first` through `last`. */
function songIds(first: number, last: number): string[] {
  return Array.from({ length: last - first + 1 }, (_, index) =>
    String(first + index),
  );
}

/** A queue of `length` songs from id 100 up, left at 110. */
function longRecord(length: number): string {
  const [item] = JSON.parse(savedRecord()).items;
  return savedRecord({
    items: songIds(100, 99 + length).map((id) => ({
      ...item,
      id,
      streamPath: `/library/stream/12/${id}`,
    })),
    originalIds: [],
    currentId: "110",
  });
}

const STREAMED_ID = /\/library\/stream\/12\/(\d+)/;

/**
 * The songs the server was asked for a byte of, to see if they still stream.
 * Not the HEAD requests that ask how loud the next ones are.
 */
function idsAskedAbout(): (string | undefined)[] {
  return mockFetch.mock.calls
    .filter(([, init]) => init.headers.Range)
    .map(([url]) => STREAMED_ID.exec(url)?.[1]);
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function savedUnder(wanted: string): Record<string, unknown>[] {
  return mockStorage.setItem.mock.calls
    .filter(([key]: [string]) => key === wanted)
    .map(([, json]: [string, string]) => JSON.parse(json));
}

function savedQueues(): Record<string, unknown>[] {
  return savedUnder(QUEUE_KEY);
}

/** What's on the phone at launch. */
function store(records: Record<string, string>): void {
  mockStorage.getItem.mockImplementation(
    async (key: string) => records[key] ?? null,
  );
}

function lastSavedQueue(): Record<string, unknown> {
  const saved = savedQueues();
  return saved[saved.length - 1];
}

function engineTrack(id: string) {
  return { id, title: "", artist: "", album: "", duration: 0, url: "" };
}

/** A playlist the engine holds, as its playlist list reports it. */
function enginePlaylist(id: string) {
  return { id, name: "Aurral", tracks: [engineTrack(id)] };
}

function deletedPlaylistIds(): string[] {
  return mockQueue.deletePlaylist.mock.calls.map(([id]) => id);
}

function queuedTracks(): { id: string; url: string; artwork: string | null }[] {
  const calls = mockQueue.addTracksToPlaylist.mock.calls as unknown as [
    string,
    { id: string; url: string; artwork: string | null }[],
  ][];
  return calls[0][1];
}

function queuedIds(): string[] {
  return queuedTracks().map((item) => item.id);
}

function lastCallback<T>(subscribe: jest.Mock): T {
  const calls = subscribe.mock.calls as unknown as [T][];
  return calls[calls.length - 1][0];
}

function engineCallbacks() {
  return {
    trackChange: lastCallback<(engineTrack: unknown, reason?: string) => void>(
      mockManager.subscribeToTrackChange,
    ),
    progress: lastCallback<(position: number, duration: number) => void>(
      mockManager.subscribeToPlaybackProgressChange,
    ),
    stateChange: lastCallback<(state: string, reason?: string) => void>(
      mockManager.subscribeToPlaybackState,
    ),
  };
}

/** Captured once: each test clears what the mocks recorded. */
let engine: ReturnType<typeof engineCallbacks>;

beforeAll(() => {
  // Wiring is lazy — a subscription registers the engine callbacks.
  facade.onTrackStarted(() => {})();
  engine = engineCallbacks();
});

async function freshFacade(): Promise<Facade> {
  let loaded: Facade | null = null;
  await jest.isolateModulesAsync(async () => {
    const client = require("@/lib/api/client");
    client.setBaseUrl("https://test.example");
    client.setAuthToken("restored-token");
    loaded = require("@/lib/player/player");
    loaded!.onTrackStarted(() => {})();
  });
  return loaded!;
}

beforeEach(() => {
  jest.clearAllMocks();
  setBaseUrl("https://test.example");
  setAuthToken("test-token-123");
  mockQueue.createPlaylist.mockResolvedValue("playlist-1");
  // Reset, not cleared: a list queued for a call that never came must not
  // reach the next test.
  mockQueue.getAllPlaylists.mockReset().mockReturnValue([]);
  mockStorage.getItem.mockResolvedValue(null);
  mockFetch.mockResolvedValue({ status: 206 });
});

/*
 * These two run first, on the shared facade: it is the only one whose hooks
 * can be read, because the isolated registry below loads its own React. It
 * has played nothing yet, so it is as cold as a restart leaves it.
 */
describe("what a restored player shows", () => {
  it("shows the saved position against the saved length", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());

    await expect(facade.restoreSavedQueue()).resolves.toBe(true);

    // Without the saved length the scrubber shows a full bar and no time.
    const { result } = await renderHook(() => facade.useProgress());
    expect(result.current).toEqual({ position: 96, duration: 214 });
  });

  it("keeps the length when the engine loads the restored track", async () => {
    engine.trackChange({
      id: "72",
      title: "Kid A",
      artist: "Radiohead",
      album: "Kid A",
      duration: 0,
      url: "",
    });

    const { result } = await renderHook(() => facade.useProgress());
    expect(result.current).toEqual({ position: 96, duration: 214 });
  });
});

describe("saving the queue", () => {
  it("keeps a cover that was found after the queue started", async () => {
    const cover = "https://img.example/kid-a.jpg";
    await facade.playQueueFrom(
      [
        {
          id: "job-1",
          title: "Kid A",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: "https://test.example/api/playlists/stream/job-1",
          artwork: null,
          streamPath: "/playlists/stream/job-1",
          coverPath: null,
          trackMbid: null,
          artistMbid: null,
          albumMbid: "album-1",
          favorite: null,
        },
      ],
      "job-1",
      album,
    );

    await facade.setQueuedAlbumCovers(new Map([["album-1", cover]]));
    await flush();

    expect((lastSavedQueue().items as { artwork: string }[])[0].artwork).toBe(
      cover,
    );
  });

  it("keeps a playlist's history choice through a restart", async () => {
    await facade.playQueueFrom(
      [
        {
          id: "job-1",
          title: "Kid A",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: `${STREAM_ROOT}/playlists/stream/job-1`,
          artwork: null,
          streamPath: "/playlists/stream/job-1",
          coverPath: null,
          trackMbid: null,
          artistMbid: null,
          albumMbid: null,
          favorite: null,
          recordHistory: false,
        },
      ],
      "job-1",
      album,
    );
    await flush();
    const saved = lastSavedQueue();
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({ ...saved, currentId: "job-1" }),
    );
    mockStorage.setItem.mockClear();

    const restarted = await freshFacade();
    await restarted.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().items).toEqual([
      expect.objectContaining({ id: "job-1", recordHistory: false }),
    ]);
  });

  it("writes the queue and the track it started on", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[1], album);
    await flush();

    const saved = lastSavedQueue();
    expect(saved).toMatchObject({
      version: 1,
      currentId: "72",
      originalIds: ["71", "72", "73"],
      album,
      shuffle: false,
      repeat: "off",
    });
    // The path, not the URL: a URL's token dies with the session.
    expect(saved.items).toEqual([
      expect.objectContaining({
        id: "71",
        streamPath: "/library/stream/12/71",
      }),
      expect.objectContaining({ id: "72" }),
      expect.objectContaining({ id: "73" }),
    ]);
    expect(saved.items).not.toContainEqual(
      expect.objectContaining({ url: expect.anything() }),
    );
  });

  // A play is reported when a track ends, which can be after a restart.
  it("writes the ids a reported play carries", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[1], album);
    await flush();

    expect(lastSavedQueue().items).toContainEqual(
      expect.objectContaining({
        id: "72",
        trackMbid: "mb-72",
        artistMbid: "artist-mb-1",
        albumMbid: "album-mb-1",
      }),
    );
  });

  it("hands the engine its own shape, without the saved path", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);

    expect(queuedTracks()[0]).not.toHaveProperty("streamPath");
    expect(queuedTracks()[0]).toMatchObject({
      id: "71",
      url: `${STREAM_ROOT}/library/stream/12/71?token=test-token-123`,
    });
  });

  it("gives the engine the cover with a token, and saves only its path", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], {
      ...album,
      coverPath: "/api/library/albums/12/cover?v=abc",
    });
    await flush();

    expect(queuedTracks()[0].artwork).toBe(
      "https://test.example/api/library/albums/12/cover?v=abc&token=test-token-123",
    );
    const saved = savedQueues().at(-1)!;
    expect((saved.items as Record<string, unknown>[])[0].coverPath).toBe(
      "/api/library/albums/12/cover?v=abc",
    );
    expect(JSON.stringify(saved)).not.toContain("test-token-123");
  });

  it("gives the engine the MBID image for an album with no cover path", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);

    expect(queuedTracks()[0].artwork).toBe(album.artworkUrl);
  });

  it("writes the position alone every few seconds, not every tick", async () => {
    const heard = jest.fn();
    const stop = facade.onQueueSaved(heard);
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    await flush();
    const before = savedQueues().length;
    heard.mockClear();

    engine.trackChange({
      id: "71",
      title: "",
      artist: "",
      album: "",
      duration: 0,
      url: "",
    });
    for (let second = 1; second <= 6; second++) {
      engine.progress(second, 300);
    }
    await flush();

    stop();

    expect(savedQueues().length).toBe(before);
    expect(savedUnder(POSITION_KEY)).toEqual([
      {
        savedAt: lastSavedQueue().savedAt,
        positionSeconds: 5,
        durationSeconds: 300,
      },
    ]);
    // The server's copy still hears the whole queue.
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0][0].queue).toMatchObject({
      currentId: "71",
      positionSeconds: 5,
      items: [{ id: "71" }, { id: "72" }, { id: "73" }],
    });
  });

  it("writes the whole queue on a tick when one that failed to load took its place", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    const moved = {
      ...facade.trackHere()!,
      id: "90",
      streamPath: "/library/stream/12/90",
    };
    mockQueue.loadPlaylist.mockRejectedValueOnce(new Error("engine"));
    await facade
      .loadMovedQueue({
        items: [moved],
        original: [moved],
        currentIndex: 0,
        position: 0,
        shuffle: false,
        repeat: "off",
        album,
        station: null,
        play: false,
      })
      .catch(() => {});

    engine.trackChange(engineTrack("90"));
    engine.progress(30, 300);
    await flush();

    expect(lastSavedQueue()).toMatchObject({
      items: [{ id: "90" }],
      currentId: "90",
      positionSeconds: 30,
    });
  });

  it("writes the position when playback pauses", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    engine.trackChange({
      id: "71",
      title: "",
      artist: "",
      album: "",
      duration: 0,
      url: "",
    });
    engine.progress(42, 300);

    await facade.pause();
    await flush();

    expect(lastSavedQueue()).toMatchObject({
      positionSeconds: 42,
      durationSeconds: 300,
    });
  });

  it("writes a queue that played out at the start of its last track, then where a scrub moves it", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[2], album);
    engine.trackChange(engineTrack("73"));
    engine.progress(299, 300);

    engine.stateChange("stopped", "end");
    await flush();
    expect(lastSavedQueue()).toMatchObject({
      currentId: "73",
      positionSeconds: 0,
      durationSeconds: 300,
    });

    await facade.seekTo(120);
    await flush();
    expect(lastSavedQueue()).toMatchObject({
      currentId: "73",
      positionSeconds: 120,
    });
  });

  it("writes a new queue at the start of its track", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    engine.trackChange({
      id: "71",
      title: "",
      artist: "",
      album: "",
      duration: 0,
      url: "",
    });
    engine.progress(96, 300);

    await facade.playAlbumFromTrack(albumTracks, albumTracks[2], album);
    await flush();

    expect(lastSavedQueue()).toMatchObject({
      currentId: "73",
      positionSeconds: 0,
    });
  });

  it("writes a new track against its own position", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    engine.trackChange(engineTrack("71"));
    engine.progress(150, 300);
    await flush();

    engine.trackChange(engineTrack("72"), "end");
    await flush();

    expect(lastSavedQueue()).toMatchObject({
      currentId: "72",
      positionSeconds: 0,
    });
  });

  it("does not write a preview clip", async () => {
    await facade.playItem({
      id: "preview-9",
      title: "Idioteque",
      artist: "Radiohead",
      album: "Kid A",
      duration: 0,
      url: "https://preview.example/9.mp3",
      artwork: null,
    });
    await flush();

    expect(savedQueues()).toHaveLength(0);
  });
});

describe("songs the Library doesn't have", () => {
  const PREVIEW = {
    id: "dz-1",
    title: "Idioteque",
    artist: "Radiohead",
    album: "Kid A",
    duration: 309,
    url: "https://test.example/clips/1?token=test-token-123",
    artwork: null,
    streamPath: null,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    isPreview: true,
    clipPath: "/clips/1",
  };

  it("writes them with where their clip is, and never the token", async () => {
    await facade.playQueueFrom([PREVIEW], "dz-1", album);
    await flush();

    expect(lastSavedQueue()).toMatchObject({
      items: [
        {
          id: "dz-1",
          streamPath: null,
          clipPath: "/clips/1",
          isPreview: true,
          duration: 309,
        },
      ],
      currentId: "dz-1",
    });
    expect(JSON.stringify(lastSavedQueue())).not.toContain("test-token");
  });

  it("brings them back paused, with nothing asked until a tap on play", async () => {
    const { url, ...saved } = PREVIEW;
    const [library] = JSON.parse(savedRecord()).items;
    mockStorage.getItem.mockResolvedValue(
      savedRecord({
        items: [saved, library],
        originalIds: ["dz-1", "71"],
        currentId: "dz-1",
      }),
    );
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);
    await flush();

    expect(queuedTracks()).toEqual([
      expect.objectContaining({ id: "dz-1", url: "" }),
      expect.objectContaining({ id: "71" }),
    ]);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls.map(([asked]) => asked)).not.toContainEqual(
      expect.stringMatching(/previews|clips/),
    );
  });

  it("finds a clip for one saved by a version that streamed it as a playlist's", async () => {
    const { url, clipPath, ...saved } = PREVIEW;
    mockStorage.getItem.mockResolvedValue(
      savedRecord({
        items: [{ ...saved, streamPath: "/playlists/stream/job-1" }],
        originalIds: ["dz-1"],
        currentId: "dz-1",
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().items).toEqual([
      expect.objectContaining({
        streamPath: null,
        clipPath: "/api/deezer/preview?artist=Radiohead&track=Idioteque",
      }),
    ]);
  });
});

describe("restoring the queue", () => {
  it("brings the queue back paused at the saved position", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);

    expect(queuedIds()).toEqual(["71", "72", "73"]);
    expect(queuedTracks()[1].url).toBe(
      `${STREAM_ROOT}/library/stream/12/72?token=restored-token`,
    );
    expect(mockQueue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
    expect(mockPlayer.playSong).not.toHaveBeenCalled();
    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(mockPlayer.seek).toHaveBeenCalledWith(96);
  });

  it("remembers the partly loaded Songs list a queue started from, for shuffle", async () => {
    const songList = {
      query: "love",
      status: "monitored",
      favorite: true,
      sort: "artist",
      direction: "desc",
      startId: "71",
      nextOffset: 1,
    };
    mockStorage.getItem.mockResolvedValue(
      savedRecord({ album: { ...album, songList } }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();

    expect(player.playerHere().album?.songList).toEqual(songList);
  });

  it("brings back a queue saved before Aurral 3.0 on the renamed stream route, and saves it that way", async () => {
    mockStorage.getItem.mockResolvedValue(
      savedRecord().replace(
        /\/library\/stream\//g,
        "/library/canonical-stream/",
      ),
    );
    // Aurral 3.0 answers the old route with a 404.
    mockFetch.mockImplementation((url: string) =>
      Promise.resolve({
        status: url.includes("/canonical-stream/") ? 404 : 206,
      }),
    );
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);
    await flush();

    expect(queuedTracks().map((item) => item.url)).toEqual(
      ["71", "72", "73"].map(
        (id) => `${STREAM_ROOT}/library/stream/12/${id}?token=restored-token`,
      ),
    );
    expect(JSON.stringify(lastSavedQueue())).not.toContain("canonical-stream");
  });

  it("deletes the playlists an earlier process left before building its own", async () => {
    // The engine loads its saved playlists back at start, every track's
    // stream URL and session token included.
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockQueue.getAllPlaylists.mockReturnValueOnce([
      enginePlaylist("stale-1"),
      enginePlaylist("stale-2"),
    ]);
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);

    expect(deletedPlaylistIds()).toEqual(["stale-1", "stale-2"]);
    const [created] = mockQueue.createPlaylist.mock.invocationCallOrder;
    for (const deleted of mockQueue.deletePlaylist.mock.invocationCallOrder) {
      expect(deleted).toBeLessThan(created);
    }
    expect(mockQueue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
  });

  it("deletes them when there is no queue to restore", async () => {
    mockQueue.getAllPlaylists.mockReturnValueOnce([enginePlaylist("stale-1")]);
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(false);

    expect(deletedPlaylistIds()).toEqual(["stale-1"]);
  });

  it("resumes from the restored position", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    const player = await freshFacade();
    await player.restoreSavedQueue();
    mockPlayer.seek.mockClear();

    await player.togglePlayback();

    expect(mockPlayer.seek).toHaveBeenCalledWith(96);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(mockPlayer.seek.mock.invocationCallOrder[0]).toBeLessThan(
      mockPlayer.play.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ["the position saved since", { savedAt: 7, positionSeconds: 145 }, 145],
    ["its own, not another queue's", { savedAt: 6, positionSeconds: 145 }, 96],
    ["its own when the later one can't be read", "{", 96],
  ])("resumes from %s", async (_, position, expected) => {
    store({
      [QUEUE_KEY]: savedRecord({ savedAt: 7 }),
      [POSITION_KEY]:
        typeof position === "string" ? position : JSON.stringify(position),
    });
    const player = await freshFacade();
    await player.restoreSavedQueue();
    mockPlayer.seek.mockClear();

    await player.togglePlayback();

    expect(mockPlayer.seek).toHaveBeenCalledWith(expected);
  });

  it("asks for the position once, not on every later play", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    const player = await freshFacade();
    await player.restoreSavedQueue();
    await player.togglePlayback();
    await player.pause();
    mockPlayer.seek.mockClear();

    await player.togglePlayback();

    expect(mockPlayer.seek).not.toHaveBeenCalled();
  });

  // Records written before the ids were saved must still restore. Their
  // tracks report plays without a recording id rather than not playing.
  it("gives the restored cover the new session's token", async () => {
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({
        ...JSON.parse(savedRecord()),
        items: albumTracks.map((item) => ({
          id: item.id,
          artwork: album.artworkUrl,
          streamPath: item.streamPath,
          coverPath: "/api/library/albums/12/cover?v=abc",
        })),
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();

    expect(queuedTracks()[0].artwork).toBe(
      "https://test.example/api/library/albums/12/cover?v=abc&token=restored-token",
    );
  });

  it("brings back a song queued from a playlist without the album's ids", async () => {
    const record = JSON.parse(savedRecord());
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({
        ...record,
        album: { ...album, albumRef: "canonical-album-12" },
        items: [
          ...record.items,
          {
            id: "job-2",
            title: "Eat Your Man",
            artist: "Dom Dolla & Nelly Furtado",
            album: "",
            artwork: null,
            streamPath: "/playlists/stream/job-2",
            coverPath: null,
            trackMbid: null,
            artistMbid: null,
            albumMbid: null,
            albumRef: null,
          },
        ],
        originalIds: [...record.originalIds, "job-2"],
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().items).toContainEqual(
      expect.objectContaining({
        id: "job-2",
        artistMbid: null,
        albumMbid: null,
        albumRef: null,
      }),
    );
  });

  it("keeps a track's favorite, Library song, album page, quality and length through a restart", async () => {
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({
        ...JSON.parse(savedRecord()),
        items: albumTracks.map((item) => ({
          id: item.id,
          streamPath: item.streamPath,
          favorite: { kind: "flow-song", key: `flow-1:${item.id}` },
          librarySong: { libraryAlbumId: "12", libraryTrackId: item.id },
          albumRef: "canonical-album-12",
          audioFormat: "FLAC",
          bitrateKbps: 1042,
          duration: 252,
        })),
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().items).toContainEqual(
      expect.objectContaining({
        id: "72",
        favorite: { kind: "flow-song", key: "flow-1:72" },
        librarySong: { libraryAlbumId: "12", libraryTrackId: "72" },
        albumRef: "canonical-album-12",
        audioFormat: "FLAC",
        bitrateKbps: 1042,
        duration: 252,
      }),
    );
  });

  it("keeps the page the queue was started from through a restart", async () => {
    const page = { pathname: "/flow/[id]", params: { id: "flow-1" } };
    mockStorage.getItem.mockResolvedValue(
      savedRecord({ album: { ...album, page } }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().album).toMatchObject({ page });
  });

  it("keeps a station and the tracks Autoplay queued through a restart", async () => {
    const station = {
      seed: {
        trackIds: [],
        albumIds: ["12"],
        artists: [{ id: "3", mbid: "artist-mb-1", name: null }],
      },
      label: "Kid A",
    };
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({
        ...JSON.parse(savedRecord()),
        items: albumTracks.map((item) => ({
          id: item.id,
          streamPath: item.streamPath,
          ...(item.id === "73" ? { autoplay: true } : {}),
        })),
        station,
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().station).toEqual(station);
    expect(lastSavedQueue().items).toEqual([
      expect.objectContaining({ id: "71", autoplay: false }),
      expect.objectContaining({ id: "72", autoplay: false }),
      expect.objectContaining({ id: "73", autoplay: true }),
    ]);
  });

  it("reads a favorite from a queue saved with only the library identity key", async () => {
    mockStorage.getItem.mockResolvedValue(
      JSON.stringify({
        ...JSON.parse(savedRecord()),
        items: albumTracks.map((item) => ({
          id: item.id,
          streamPath: item.streamPath,
          identityKey: `recording:${item.id}`,
        })),
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(lastSavedQueue().items).toContainEqual(
      expect.objectContaining({
        id: "72",
        favorite: { kind: "song", key: "recording:72" },
      }),
    );
  });

  it("drops a track the server no longer streams", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockImplementation((url: string) =>
      Promise.resolve({ status: url.includes("/73") ? 404 : 206 }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(mockQueue.removeTracksFromPlaylist).toHaveBeenCalledWith(
      "playlist-1",
      ["73"],
    );
    expect(mockPlayer.playSong).not.toHaveBeenCalled();
    expect(lastSavedQueue()).toMatchObject({
      items: [{ id: "71" }, { id: "72" }],
      currentId: "72",
      positionSeconds: 96,
    });
  });

  it("keeps every track when the server cannot be reached", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockRejectedValue(new Error("offline"));
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);
    await flush();

    expect(queuedTracks()).toHaveLength(3);
    expect(mockQueue.removeTracksFromPlaylist).not.toHaveBeenCalled();
  });

  it("moves on to the next track, paused, when the server no longer has the saved one", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockImplementation((url: string) =>
      Promise.resolve({ status: url.includes("/72") ? 404 : 206 }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(mockPlayer.playSong).toHaveBeenCalledWith("73", "playlist-1");
    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(mockQueue.removeTracksFromPlaylist).toHaveBeenCalledWith(
      "playlist-1",
      ["72"],
    );
    expect(lastSavedQueue()).toMatchObject({
      currentId: "73",
      positionSeconds: 0,
    });
  });

  it("streams a restored queue as Aurral's MP4 copies on iOS once the server lists them", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes("/health/bootstrap")
          ? {
              status: 200,
              ok: true,
              text: () =>
                Promise.resolve(
                  JSON.stringify({
                    api: { version: 2, features: ["streamMp4"] },
                  }),
                ),
            }
          : { status: 206 },
      ),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();

    expect(queuedTracks().map(({ url }) => url)).toEqual(
      ["71", "72", "73"].map(
        (id) =>
          `${STREAM_ROOT}/library/stream/12/${id}?` +
          `${IS_IOS ? "format=mp4&" : ""}token=restored-token`,
      ),
    );
  });

  it("offline, keeps the whole queue, plays saved tracks from their files, and moves on to one from a track that isn't saved", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockRejectedValue(new Error("offline"));
    mockPhone.offline = true;
    mockPhone.saved.set("71", "/files/71.flac");
    mockPhone.saved.set("73", "/files/73.flac");
    const player = await freshFacade();

    try {
      await expect(player.restoreSavedQueue()).resolves.toBe(true);

      // The rest play again once the connection is back.
      expect(queuedTracks().map(({ id, url }) => [id, url])).toEqual([
        ["71", "/files/71.flac"],
        ["72", `${STREAM_ROOT}/library/stream/12/72?token=restored-token`],
        ["73", "/files/73.flac"],
      ]);
      expect(mockFetch).not.toHaveBeenCalled();

      // The restore left 72 paused. Play goes to the next saved track.
      expect(mockPlayer.playSong).not.toHaveBeenCalled();
      await player.resume();
      await flush();
      expect(mockPlayer.playSong).toHaveBeenCalledWith("73", "playlist-1");
      expect(mockPlayer.play).toHaveBeenCalled();
    } finally {
      mockPhone.offline = false;
      mockPhone.saved.clear();
    }
  });

  it("forgets a queue whose tracks have all gone", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    mockFetch.mockResolvedValue({ status: 404 });
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();

    expect(player.hasQueue()).toBe(false);
    expect(deletedPlaylistIds()).toEqual(["playlist-1"]);
    expect(mockStorage.removeItem).toHaveBeenCalledWith(QUEUE_KEY);
  });

  it("plays what's tapped at once while the server is slow to answer", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    let giveUp = () => {};
    mockFetch.mockReturnValue(
      new Promise((_, reject) => {
        giveUp = () => reject(new Error("timed out"));
      }),
    );
    mockQueue.createPlaylist
      .mockResolvedValueOnce("playlist-1")
      .mockResolvedValueOnce("playlist-2");
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);
    await player.playAlbumFromTrack(albumTracks, albumTracks[2], album);

    expect(mockQueue.loadPlaylist).toHaveBeenLastCalledWith("playlist-2", 2);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    giveUp();
  });

  it("leaves a queue started since the restore as it is", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    let answer = (_response: { status: number }) => {};
    mockFetch.mockImplementation((url: string) =>
      url.includes("/72")
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve({ status: 206 }),
    );
    mockQueue.createPlaylist
      .mockResolvedValueOnce("playlist-1")
      .mockResolvedValueOnce("playlist-2");
    const player = await freshFacade();
    await player.restoreSavedQueue();
    await player.playAlbumFromTrack(
      [...albumTracks, track("74", "How to Disappear Completely")],
      albumTracks[0],
      album,
    );

    answer({ status: 404 });
    await flush();

    expect(mockQueue.removeTracksFromPlaylist).not.toHaveBeenCalled();
    expect(idsAskedAbout()).not.toContain("74");
  });

  it("asks about a long queue's current song and next five, and about the rest as they come up", async () => {
    mockStorage.getItem.mockResolvedValue(longRecord(1_500));
    mockPhone.saved.set("112", "/files/112.flac");
    const player = await freshFacade();

    try {
      await player.restoreSavedQueue();
      await flush();
      expect(idsAskedAbout()).toEqual(["110", "111", "113", "114", "115"]);

      mockFetch.mockClear();
      engineCallbacks().trackChange(engineTrack("111"));
      await flush();
      expect(idsAskedAbout()).toEqual(["116"]);
    } finally {
      mockPhone.saved.clear();
    }
  });

  it("asks about the songs a shuffle, a jump and repeat all bring up", async () => {
    mockStorage.getItem.mockResolvedValue(longRecord(30));
    mockPlayer.getState.mockResolvedValueOnce({
      currentTrack: engineTrack("110"),
    } as never);
    // Moves the first upcoming song to the end and each other one up a place.
    const random = jest.spyOn(Math, "random").mockReturnValue(0);
    const player = await freshFacade();

    try {
      await player.restoreSavedQueue();
      await flush();

      mockFetch.mockClear();
      await player.setShuffle(true);
      expect(idsAskedAbout()).toEqual(["116"]);

      mockFetch.mockClear();
      await player.playQueueItem("128");
      expect(idsAskedAbout()).toEqual(["128", "129"]);

      mockFetch.mockClear();
      await player.setRepeatMode("all");
      expect(idsAskedAbout()).toEqual(["100", "101", "102"]);
    } finally {
      random.mockRestore();
    }
  });

  it("drops a run of gone songs longer than it asks about at once", async () => {
    mockStorage.getItem.mockResolvedValue(longRecord(40));
    mockFetch.mockImplementation((url: string) => {
      const id = Number(STREAMED_ID.exec(url)?.[1]);
      return Promise.resolve({ status: id >= 110 && id <= 122 ? 404 : 206 });
    });
    const player = await freshFacade();

    await player.restoreSavedQueue();
    for (let batch = 0; batch < 4; batch++) await flush();

    // The 13 that are gone, then the next six.
    expect(idsAskedAbout()).toEqual(songIds(110, 128));
    expect(player.playerHere().items.map(({ id }) => id)).toEqual([
      ...songIds(100, 109),
      ...songIds(123, 139),
    ]);
    expect(lastSavedQueue()).toMatchObject({ currentId: "123" });
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });

  it("goes on asking once a clip has played in the queue's place", async () => {
    mockStorage.getItem.mockResolvedValue(longRecord(20));
    const player = await freshFacade();
    await player.restoreSavedQueue();
    await player.playInPlaceOfQueue({
      id: "review-1",
      title: "Optimistic",
      artist: "Radiohead",
      album: "Kid A",
      duration: 30,
      url: "https://test.example/clip.mp3",
      artwork: null,
    });
    await player.returnToQueue();

    mockFetch.mockClear();
    engineCallbacks().trackChange(engineTrack("111"));

    expect(idsAskedAbout()).toEqual(["116"]);
  });

  it("stops asking about the queue once the server doesn't answer", async () => {
    mockStorage.getItem.mockResolvedValue(longRecord(20));
    mockFetch.mockRejectedValue(new Error("timed out"));
    const player = await freshFacade();

    await player.restoreSavedQueue();
    await flush();
    engineCallbacks().trackChange(engineTrack("111"));
    await flush();

    expect(idsAskedAbout()).toEqual(songIds(110, 115));
    expect(player.playerHere().items).toHaveLength(20);
  });

  it("ignores a position and a length that are not finite", async () => {
    mockStorage.getItem.mockResolvedValue(
      savedRecord()
        .replace('"positionSeconds":96', '"positionSeconds":1e400')
        .replace('"durationSeconds":214', '"durationSeconds":1e400'),
    );
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(true);

    expect(mockPlayer.seek).not.toHaveBeenCalled();
  });

  it("ignores a record written by another version", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord({ version: 99 }));
    const player = await freshFacade();

    await expect(player.restoreSavedQueue()).resolves.toBe(false);
    expect(mockQueue.createPlaylist).not.toHaveBeenCalled();
  });

  it("brings a copy of a song back as itself, at its own place", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album, {
      shuffle: false,
    });
    await facade.playNextInQueue([albumTracks[0]], album);
    engine.trackChange(engineTrack("71#2"), "skip");
    await flush();
    const saved = lastSavedQueue();
    expect(saved).toMatchObject({
      currentId: "71#2",
      originalIds: ["71", "71#2", "72", "73"],
    });
    mockStorage.getItem.mockResolvedValue(JSON.stringify(saved));
    mockQueue.addTracksToPlaylist.mockClear();
    mockQueue.loadPlaylist.mockClear();
    const player = await freshFacade();

    await player.restoreSavedQueue();

    expect(queuedIds()).toEqual(["71", "71#2", "72", "73"]);
    expect(mockQueue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 1);
  });

  it("brings the listener's own queue back, still ahead of the album", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album, {
      shuffle: false,
    });
    await facade.addToQueue([track("81", "Pyramid Song")], album);
    await flush();
    mockStorage.getItem.mockResolvedValue(JSON.stringify(lastSavedQueue()));
    const player = await freshFacade();
    await player.restoreSavedQueue();
    mockQueue.addTracksToPlaylist.mockClear();

    await player.addToQueue([track("82", "Knives Out")], album);

    // After 71 and 81, ahead of 72.
    expect(mockQueue.addTracksToPlaylist).toHaveBeenCalledWith(
      "playlist-1",
      [expect.objectContaining({ id: "82" })],
      2,
    );
  });

  it("restores the shuffled order and the repeat mode", async () => {
    mockStorage.getItem.mockResolvedValue(
      savedRecord({
        items: [
          {
            id: "73",
            title: "The National Anthem",
            artist: "Radiohead",
            album: "Kid A",
            artwork: null,
            streamPath: "/library/stream/12/73",
            coverPath: null,
          },
          {
            id: "71",
            title: "Everything In Its Right Place",
            artist: "Radiohead",
            album: "Kid A",
            artwork: null,
            streamPath: "/library/stream/12/71",
            coverPath: null,
          },
        ],
        originalIds: ["71", "73"],
        currentId: "73",
        shuffle: true,
        repeat: "all",
      }),
    );
    const player = await freshFacade();

    await player.restoreSavedQueue();

    expect(queuedIds()).toEqual(["73", "71"]);
    expect(mockPlayer.setRepeatMode).toHaveBeenCalledWith("Playlist");
  });

  it("leaves a playing queue alone", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    const player = await freshFacade();
    await player.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    mockQueue.createPlaylist.mockClear();
    mockQueue.getAllPlaylists.mockReturnValue([enginePlaylist("playlist-1")]);

    await expect(player.restoreSavedQueue()).resolves.toBe(false);
    expect(mockQueue.createPlaylist).not.toHaveBeenCalled();
    expect(mockQueue.deletePlaylist).not.toHaveBeenCalled();
  });
});

describe("forgetting the queue", () => {
  it("stops the player and empties the queue", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    mockQueue.deletePlaylist.mockClear();
    mockQueue.getAllPlaylists.mockReturnValueOnce([
      enginePlaylist("playlist-1"),
      enginePlaylist("stale-1"),
    ]);

    await facade.forgetQueue();
    await flush();

    expect(mockPlayer.pause).toHaveBeenCalled();
    // Every playlist, not only the queue: the engine keeps earlier sessions'
    // playlists on disk.
    expect(deletedPlaylistIds()).toEqual(["playlist-1", "stale-1"]);
    expect(mockStorage.removeItem).toHaveBeenCalledWith(QUEUE_KEY);

    const { result } = await renderHook(() => facade.useHasQueue());
    expect(result.current).toBe(false);
  });

  it("forgets the queue even when the engine will not stop", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    mockPlayer.pause.mockClear();
    mockQueue.deletePlaylist.mockClear();
    mockPlayer.pause.mockRejectedValueOnce(new Error("engine"));
    mockQueue.getAllPlaylists.mockReturnValueOnce([
      enginePlaylist("playlist-1"),
    ]);

    await expect(facade.forgetQueue()).resolves.toBeUndefined();
    await flush();

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    // The token-bearing playlist still goes.
    expect(deletedPlaylistIds()).toEqual(["playlist-1"]);
    expect(mockStorage.removeItem).toHaveBeenCalledWith(QUEUE_KEY);
  });

  it("forgets the queue even when the playlist will not delete", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    mockPlayer.pause.mockClear();
    mockQueue.deletePlaylist.mockClear();
    mockQueue.deletePlaylist.mockRejectedValueOnce(new Error("engine"));
    mockQueue.getAllPlaylists.mockReturnValueOnce([
      enginePlaylist("playlist-1"),
      enginePlaylist("stale-1"),
    ]);

    await expect(facade.forgetQueue()).resolves.toBeUndefined();
    await flush();

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    // One refusal does not keep the others.
    expect(deletedPlaylistIds()).toEqual(["playlist-1", "stale-1"]);
    expect(mockStorage.removeItem).toHaveBeenCalledWith(QUEUE_KEY);
  });

  it("deletes earlier sessions' playlists on a sign-out with nothing played", async () => {
    // A launch with no saved queue never starts the engine, so the playlists
    // it loaded from disk are still there, and the facade has no current one.
    mockQueue.getAllPlaylists.mockReturnValueOnce([enginePlaylist("stale-1")]);
    const player = await freshFacade();

    await player.forgetQueue();

    expect(deletedPlaylistIds()).toEqual(["stale-1"]);
  });

  it("outlasts a save that has not landed yet", async () => {
    // A store, because what matters is the order the writes land in, not the
    // order they were called in.
    const store: Record<string, string> = {};
    let landWrite = () => {};
    const pending = new Promise<void>((resolve) => {
      landWrite = resolve;
    });
    mockStorage.setItem
      .mockImplementationOnce(async (key: string, value: string) => {
        await pending;
        store[key] = value;
      })
      .mockImplementation(async (key: string, value: string) => {
        store[key] = value;
      });
    mockStorage.removeItem.mockImplementation(async (key: string) => {
      delete store[key];
    });

    // The play queues a write that is slow to land.
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    const forgetting = facade.forgetQueue();
    landWrite();
    await forgetting;
    await flush();

    expect(store[QUEUE_KEY]).toBeUndefined();
  });
});

describe("putting the queue away for another account", () => {
  it("empties the player and leaves the queue saved where it stopped", async () => {
    await facade.playAlbumFromTrack(albumTracks, albumTracks[0], album);
    engine.progress(3, 200);
    mockStorage.setItem.mockClear();

    await facade.putAwayQueue();

    expect(mockPlayer.pause).toHaveBeenCalled();
    expect(facade.hasQueue()).toBe(false);
    const saved = mockStorage.setItem.mock.calls.filter(
      ([key]) => key === QUEUE_KEY,
    );
    expect(JSON.parse(saved[saved.length - 1][1])).toMatchObject({
      positionSeconds: 3,
    });
    expect(mockStorage.removeItem).not.toHaveBeenCalledWith(QUEUE_KEY);
  });

  it("doesn't wait on a server out of reach after a restore, nor lose its queue", async () => {
    mockStorage.getItem.mockResolvedValue(savedRecord());
    const asked = new Promise<void>((resolve) => {
      mockFetch.mockImplementation((_url: string, init: RequestInit) => {
        resolve();
        return new Promise((_, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        );
      });
    });
    const player = await freshFacade();
    await player.restoreSavedQueue();
    await asked;

    await player.putAwayQueue();
    await flush();

    expect(player.hasQueue()).toBe(false);
    expect(mockStorage.removeItem).not.toHaveBeenCalledWith(QUEUE_KEY);
  });
});
