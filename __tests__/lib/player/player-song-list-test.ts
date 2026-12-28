jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

let mockOffline = false;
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
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockOffline,
  isMetered: () => false,
  onMeteredChange: () => () => {},
  networkKnown: () => Promise.resolve(),
  onNetworkChange: () => () => {},
}));
const mockGetLibraryRadio = jest.fn();
jest.mock("@/lib/api/radio", () => ({
  getLibraryRadio: (...args: unknown[]) => mockGetLibraryRadio(...args),
}));
const mockGetLibraryQueue = jest.fn();
jest.mock("@/lib/api/library-queue", () => ({
  LIBRARY_QUEUE_PAGE: 100,
  getLibraryQueue: (...args: unknown[]) => mockGetLibraryQueue(...args),
}));

import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  addToQueue,
  clearFromQueue,
  forgetQueue,
  onTrackStarted,
  playQueueFrom,
  removeFromQueue,
  setShuffle,
} from "@/lib/player/player";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  queueTrackToPlayerTrack,
  type PlayerAlbumContext,
} from "@/lib/player/track-item";
import type { LibraryQueueTrack, Track } from "@/lib/types/library";
import { PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const engine = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

/** Songs "1" to "1000", in the list's order. */
const LIST_LENGTH = 1000;
const listIds = Array.from({ length: LIST_LENGTH }, (_, i) => String(i + 1));

/** A song as POST /library/tracks/queue sends it. */
function listSong(id: string): LibraryQueueTrack {
  return {
    id,
    title: `Song ${id}`,
    artist: "Portishead",
    album: "Dummy",
    streamPath: `/library/stream/30/${id}`,
    streamFormat: "flac",
    quality: "FLAC",
    durationMs: 200_000,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    libraryTrackId: Number(id),
    libraryAlbumId: 30,
    libraryArtistId: 5,
    artworkUrl: null,
    artworkSource: "album",
  };
}

type QueueAsk = { shuffle: boolean; offset?: number; exclude?: string[] };

/** Aurral's answer: up to 100 songs, at random or from `offset` on. */
function answerFromList(_spec: unknown, ask: QueueAsk) {
  const excluded = new Set(ask.exclude);
  const left = ask.shuffle
    ? listIds
        .filter((id) => !excluded.has(id))
        .map((id) => ({ id, rank: Math.random() }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ id }) => id)
    : listIds.slice(ask.offset ?? 0);
  return Promise.resolve({
    tracks: left.slice(0, 100).map(listSong),
    hasMore: left.length > 100,
  });
}

const FILTERS = { query: "love", sort: "artist", direction: "desc" };

function songsContext(startId: string): PlayerAlbumContext {
  return {
    albumTitle: "Songs",
    artistName: "",
    coverPath: null,
    artworkUrl: null,
    albumMbid: null,
    artistMbid: null,
    songList: { ...FILTERS, startId, nextOffset: Number(startId) },
  };
}

/** Tap a song in the list with its first `loaded` songs on the phone. */
async function tapSong(startId: string, loaded = 100): Promise<void> {
  const items = listIds
    .slice(0, loaded)
    .map((id) => queueTrackToPlayerTrack(listSong(id), null)!);
  await playQueueFrom(items, startId, songsContext(startId));
  moveTo(startId);
  await settle();
}

async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function toggleShuffle(on: boolean): Promise<void> {
  await setShuffle(on);
  await settle();
}

const extra: Track = {
  id: "5001",
  mbid: "",
  trackName: "Extra",
  title: "Extra",
  trackNumber: 1,
  hasFile: true,
  size: 1,
  quality: "FLAC",
  streamPath: "/library/stream/50/5001",
  streamFormat: "flac",
  available: true,
};

let moveTo: (id: string) => void;
let emitPlaying: () => void;
// The engine's playlist, so the tests read the order the queue ends up in.
let playlistIds: string[] = [];

/** How many of `ids` the list had not loaded when it was tapped. */
const notLoaded = (ids: string[]) => ids.filter((id) => Number(id) > 100);

beforeAll(() => {
  onTrackStarted(() => {})();
  const trackChange = manager.subscribeToTrackChange.mock.calls[0][0];
  const stateChange = manager.subscribeToPlaybackState.mock.calls[0][0];
  emitPlaying = () => stateChange("playing", undefined);
  moveTo = (id) => {
    const track = {
      id,
      title: "",
      artist: "",
      album: "",
      duration: 0,
      url: "",
    };
    trackChange(track);
    engine.getState.mockResolvedValue({
      currentTrack: track,
      currentPosition: 0,
      totalDuration: 0,
      currentState: "playing",
      currentPlaylistId: "playlist-1",
      currentIndex: playlistIds.indexOf(id),
      currentPlayingType: "playlist",
    });
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockOffline = false;
  setBaseUrl("https://test.example");
  setAuthToken("test-token-123");
  playlistIds = [];
  queue.createPlaylist.mockImplementation(() => {
    playlistIds = [];
    return Promise.resolve("playlist-1");
  });
  queue.addTracksToPlaylist.mockImplementation((_, tracks, index) => {
    playlistIds.splice(
      index ?? playlistIds.length,
      0,
      ...tracks.map((t) => t.id),
    );
    return Promise.resolve();
  });
  queue.removeTracksFromPlaylist.mockImplementation((_, ids) => {
    playlistIds = playlistIds.filter((id) => !ids.includes(id));
    return Promise.resolve();
  });
  queue.reorderTrackInPlaylist.mockImplementation((_, trackId, newIndex) => {
    playlistIds.splice(playlistIds.indexOf(trackId), 1);
    playlistIds.splice(newIndex, 0, trackId);
    return Promise.resolve();
  });
  mockGetLibraryQueue.mockImplementation(answerFromList);
  mockGetLibraryRadio.mockResolvedValue([]);
});

afterEach(async () => {
  setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
  await setShuffle(false);
  await forgetQueue();
  await settle();
});

describe("shuffling a Songs list that has only partly loaded", () => {
  it("draws the queue from the whole list when a song is tapped with shuffle on", async () => {
    await setShuffle(true);

    await tapSong("7");

    expect(playlistIds[0]).toBe("7");
    expect(playlistIds).toHaveLength(501);
    expect(new Set(playlistIds).size).toBe(501);
    // About nine in ten of the list's songs hadn't loaded.
    expect(notLoaded(playlistIds).length).toBeGreaterThan(350);
    // The songs the list shows, not the whole Library.
    expect(mockGetLibraryQueue).toHaveBeenCalledWith(
      expect.objectContaining(FILTERS),
      expect.objectContaining({ shuffle: true }),
    );
  });

  it("draws the songs still to come from the whole list once shuffle is turned on", async () => {
    await tapSong("1");
    expect(playlistIds).toEqual(listIds.slice(0, 100));
    moveTo("2");

    await toggleShuffle(true);

    expect(playlistIds.slice(0, 2)).toEqual(["1", "2"]);
    expect(playlistIds).toHaveLength(502);
    expect(new Set(playlistIds).size).toBe(502);
    expect(notLoaded(playlistIds).length).toBeGreaterThan(350);
  });

  it("can draw a song above the tapped one, which hasn't been heard", async () => {
    await tapSong("90");
    mockGetLibraryQueue.mockImplementation((_spec, { exclude }: QueueAsk) =>
      Promise.resolve({
        tracks: ["3", "90", "700"]
          .filter((id) => !exclude?.includes(id))
          .map(listSong),
        hasMore: false,
      }),
    );

    await toggleShuffle(true);

    // The one behind keeps its place for Previous, so a copy of it is queued.
    expect(playlistIds.slice(90)).toEqual(["3#2", "700"]);
  });

  it("goes back to the list after the tapped song once shuffle is off", async () => {
    await setShuffle(true);
    await tapSong("60");

    await toggleShuffle(false);

    expect(playlistIds[0]).toBe("60");
    expect(playlistIds.slice(1)).toEqual(listIds.slice(60, 560));
  });

  it("picks the list up where it was left, without the songs already heard", async () => {
    await tapSong("1");
    moveTo("2");
    moveTo("3");
    await toggleShuffle(true);
    const drawn = playlistIds[3];
    moveTo(drawn);

    await toggleShuffle(false);

    expect(playlistIds.slice(0, 4)).toEqual(["1", "2", "3", drawn]);
    expect(playlistIds.slice(4, 104)).toEqual(
      listIds.filter((id) => id !== drawn).slice(3, 103),
    );
  });

  it("keeps the listener's own queue next", async () => {
    await tapSong("1");
    await addToQueue([extra], songsContext("1"));

    await toggleShuffle(true);

    expect(playlistIds.slice(0, 2)).toEqual(["1", "5001"]);
    expect(notLoaded(playlistIds.slice(2)).length).toBeGreaterThan(350);
  });

  it("doesn't call on Autoplay while the songs are being replaced", async () => {
    await setShuffle(true);
    queue.removeTracksFromPlaylist.mockImplementation(async (_, ids) => {
      playlistIds = playlistIds.filter((id) => !ids.includes(id));
      emitPlaying();
    });

    await tapSong("1");

    expect(queue.removeTracksFromPlaylist).toHaveBeenCalled();
    expect(mockGetLibraryRadio).not.toHaveBeenCalled();
  });

  it("stays within the queue length in Settings", async () => {
    setPlaybackSettings({ queueLimit: 50 });
    await setShuffle(true);

    await tapSong("1");

    expect(playlistIds).toHaveLength(50);
    expect(notLoaded(playlistIds).length).toBeGreaterThan(20);
  });

  it("doesn't bring back a song taken out of the queue", async () => {
    await tapSong("1");
    await removeFromQueue(["5"]);
    mockGetLibraryQueue.mockResolvedValue({
      tracks: ["5", "700"].map(listSong),
      hasMore: false,
    });

    await toggleShuffle(true);

    expect(playlistIds).toEqual(["1", "700"]);
  });

  it("doesn't refill a queue the listener cleared", async () => {
    await tapSong("1");
    await clearFromQueue(playlistIds.slice(1), "source");

    await toggleShuffle(true);

    expect(playlistIds).toEqual(["1"]);
  });

  it("only acts on the last of several quick presses", async () => {
    await tapSong("1");

    void setShuffle(true);
    void setShuffle(false);
    await settle();

    expect(playlistIds).toEqual(listIds.slice(0, 501));
  });

  it.each([
    [
      "Aurral doesn't answer",
      () => mockGetLibraryQueue.mockRejectedValue(new Error("away")),
    ],
    [
      "the phone is offline",
      () => {
        mockOffline = true;
      },
    ],
  ])("shuffles the loaded songs when %s", async (_when, goAway) => {
    goAway();
    await setShuffle(true);

    await tapSong("1");

    expect(playlistIds[0]).toBe("1");
    expect(playlistIds).not.toEqual(listIds.slice(0, 100));
    expect([...playlistIds].sort()).toEqual(listIds.slice(0, 100).sort());
    // And they go back to the list's order.
    await toggleShuffle(false);
    expect(playlistIds).toEqual(listIds.slice(0, 100));
  });

  it("leaves a list that had loaded in full to the phone", async () => {
    await setShuffle(true);
    const items = listIds
      .slice(0, 20)
      .map((id) => queueTrackToPlayerTrack(listSong(id), null)!);

    await playQueueFrom(items, "1", { ...songsContext("1"), songList: null });
    await settle();

    expect(mockGetLibraryQueue).not.toHaveBeenCalled();
    expect([...playlistIds].sort()).toEqual(listIds.slice(0, 20).sort());
  });
});
