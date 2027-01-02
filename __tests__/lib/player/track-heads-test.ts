let mockCachedFile: string | null = null;
const mockSavedFiles = new Map<string, string>();
const mockSetPrefetchWindow = jest.fn();
jest.mock("@/lib/offline/saved-library", () => ({
  savedFilePath: (id: string) => mockSavedFiles.get(id) ?? null,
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
  cachedFilePath: () => mockCachedFile,
  conversionEndsBefore: () => Promise.resolve(false),
  checkConversion: () => Promise.resolve(false),
  cachedTranscode: () => undefined,
  cancelTranscodes: () => {},
  audioCacheReady: () => Promise.resolve(),
  markPlayed: () => {},
  setStreamAheadReader: () => {},
  setPrefetchWindow: (...args: unknown[]) => mockSetPrefetchWindow(...args),
  onCachedFilesChange: () => () => {},
}));
const mockCachedHead = jest.fn();
jest.mock("@/lib/offline/head-cache", () => ({
  cachedHead: (...args: unknown[]) => mockCachedHead(...args),
}));

import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  forgetQueue,
  onTrackStarted,
  playQueueFrom,
} from "@/lib/player/player";
import { toEngineTrack } from "@/lib/player/track-sources";
import type { PlayerAlbumContext, PlayerTrack } from "@/lib/player/track-item";

const SONGS: PlayerAlbumContext = {
  albumTitle: "Songs",
  artistName: "",
  coverPath: null,
  artworkUrl: null,
  albumMbid: null,
  artistMbid: null,
};

const HEAD = {
  path: "/caches/heads/1.flac",
  bytes: 4,
  totalBytes: 40,
  since: 1,
};

function song(id: string, more: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id,
    title: `Song ${id}`,
    artist: "Portishead",
    album: "Dummy",
    duration: 200,
    url: `https://test.example/api/library/stream/30/${id}?token=token-1`,
    artwork: null,
    streamPath: `/library/stream/30/${id}`,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    audioFormat: "FLAC",
    ...more,
  };
}

const songs = Array.from({ length: 14 }, (_, index) => song(String(index + 1)));

/** The tracks last named to fetch the file of, and the head of. */
function lastWindow() {
  const [files, , , heads] = mockSetPrefetchWindow.mock.calls.at(-1)!;
  const idsOf = (tracks: { id: string }[]) => tracks.map(({ id }) => id);
  return { files: idsOf(files), heads: idsOf(heads) };
}

beforeAll(() => {
  // The player listens for settings once it's wired.
  onTrackStarted(() => {})();
});

beforeEach(async () => {
  setBaseUrl("https://test.example");
  setAuthToken("token-1");
  await forgetQueue();
  mockCachedFile = null;
  mockSavedFiles.clear();
  mockCachedHead.mockReset().mockReturnValue(null);
  setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
});

it("asks for the heads of the next ten, past the files Prefetch Ahead asks for", async () => {
  await playQueueFrom(songs, "2", SONGS);

  expect(lastWindow()).toEqual({
    files: ["3"],
    heads: songs.slice(2, 12).map(({ id }) => id),
  });
  expect(mockSetPrefetchWindow.mock.calls.at(-1)![3][0]).toEqual({
    id: "3",
    head: {
      streamPath: "/library/stream/30/3",
      copy: "original",
      audioFormat: "FLAC",
      duration: 200,
    },
  });

  setPlaybackSettings({ prefetchAhead: 0 });
  expect(lastWindow()).toEqual({ files: [], heads: [] });
});

it("asks for no head of a saved track or a preview, nor of a conversion", async () => {
  mockSavedFiles.set("2", "/files/2.flac");
  const queue = [
    songs[0],
    songs[1],
    song("3", { isPreview: true, streamPath: null }),
    songs[3],
  ];
  await playQueueFrom(queue, "1", SONGS);
  expect(lastWindow().heads).toEqual(["4"]);

  const { transcoding } = DEFAULT_PLAYBACK_SETTINGS;
  setPlaybackSettings({
    transcoding: {
      ...transcoding,
      wifi: { ...transcoding.wifi, format: "mp3" },
      cellular: { ...transcoding.cellular, format: "mp3" },
    },
  });
  await playQueueFrom(queue, "1", SONGS);
  expect(lastWindow().heads).toEqual([]);
});

it("has the engine start a stream from its head, but not a file", async () => {
  mockCachedHead.mockReturnValue(HEAD);

  expect(toEngineTrack(songs[0]).extraPayload).toMatchObject({
    pocketHead: HEAD,
  });
  expect(mockCachedHead).toHaveBeenCalledWith("1", "original");

  mockCachedFile = "/caches/prefetch/1.flac";
  expect(toEngineTrack(songs[0]).extraPayload).not.toHaveProperty("pocketHead");
});
