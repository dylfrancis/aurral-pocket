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

// Which tracks are on the phone, and whether there's a connection. Online with
// nothing saved unless a test says otherwise.
const mockSavedFiles = new Map<string, string>();
/** Saved copies converted to a smaller quality, by track id. */
const mockSavedTranscodes = new Map<string, unknown>();
/** The format and bitrate each saved copy plays as, by track id. */
const mockSavedQualities = new Map<string, unknown>();
const mockSavedListeners: ((trackIds: string[]) => void)[] = [];
const mockSetPlayingTrack = jest.fn();
const mockSavedLoudness = new Map<string, number>();
/** Saved files that are gone, which the player finds out on a failure. */
const mockLostSaves = new Set<string>();
let mockOffline = false;
let mockSessionRefused = false;
jest.mock("@/lib/offline/saved-library", () => ({
  savedFilePath: (id: string) => mockSavedFiles.get(id) ?? null,
  forgetLostSave: (id: string) => {
    if (!mockLostSaves.delete(id)) return false;
    mockSavedFiles.delete(id);
    return true;
  },
  savedLoudness: (id: string) => mockSavedLoudness.get(id),
  canPlayNow: (id: string) =>
    !mockOffline || mockSavedFiles.has(id) || mockCachedFiles.has(id),
  savedLibraryReady: () => Promise.resolve(),
  savedTranscode: (id: string) => mockSavedTranscodes.get(id),
  savedCopyQuality: (id: string, path: string) =>
    path === mockSavedFiles.get(id) ? mockSavedQualities.get(id) : undefined,
  isSavedFilePath: (id: string, path: string) =>
    mockSavedFiles.get(id) === path,
  onSavedFilesChange: (listener: (trackIds: string[]) => void) => {
    mockSavedListeners.push(listener);
    return () => {};
  },
  setPlayingTrack: (id: string | null) => mockSetPlayingTrack(id),
}));
// The cache's files, the windows it's given, and its change listeners.
const mockCachedFiles = new Map<string, string>();
/** Converted files the cache holds, by the path the engine plays. */
const mockCachedTranscodes = new Map<string, unknown>();
/** Whether Aurral makes a conversion again, for a stream that failed. */
const mockCheckConversion = jest.fn<Promise<boolean>, [string, unknown]>();
/** Whether a conversion has nothing left at the place a stream failed from. */
const mockConversionEndsBefore = jest.fn<Promise<boolean>, unknown[]>(() =>
  Promise.resolve(false),
);
const mockSetPrefetchWindow = jest.fn();
/** Fetched files that went missing, until the player has said so. */
const mockLostFiles = new Set<string>();
const mockCacheListeners: ((trackIds: string[]) => void)[] = [];
jest.mock("@/lib/offline/audio-cache", () => ({
  sessionRefused: () => mockSessionRefused,
  cachedFilePath: (id: string) => mockCachedFiles.get(id) ?? null,
  takeLostFile: (id: string) => mockLostFiles.delete(id),
  dropUnplayableFile: (id: string, path: string) => {
    if (mockCachedFiles.get(id) !== path) return false;
    mockCachedFiles.delete(id);
    mockLostFiles.add(id);
    mockCacheListeners.forEach((listener) => listener([id]));
    return true;
  },
  conversionEndsBefore: (...args: unknown[]) =>
    mockConversionEndsBefore(...args),
  checkConversion: (streamPath: string, request: unknown) =>
    mockCheckConversion(streamPath, request),
  cachedTranscode: (_id: string, url: string) => mockCachedTranscodes.get(url),
  cancelTranscodes: () => {},
  audioCacheReady: () => Promise.resolve(),
  markPlayed: () => {},
  setStreamAheadReader: () => {},
  setPrefetchWindow: (...args: unknown[]) => mockSetPrefetchWindow(...args),
  onCachedFilesChange: (listener: (trackIds: string[]) => void) => {
    mockCacheListeners.push(listener);
    return () => {};
  },
}));
const mockNetworkListeners: ((offline: boolean) => void)[] = [];
const mockMeteredListeners: (() => void)[] = [];
let mockMetered = false;
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockOffline,
  isMetered: () => mockMetered,
  onMeteredChange: (listener: () => void) => {
    mockMeteredListeners.push(listener);
    return () => {};
  },
  networkKnown: () => Promise.resolve(),
  onNetworkChange: (listener: (offline: boolean) => void) => {
    mockNetworkListeners.push(listener);
    return () => {};
  },
}));

/** Whether Aurral finds the whole song, by title, and whether it has a clip. */
const mockPrepareFullPreview = jest.fn<Promise<boolean>, [{ title: string }]>();
const mockClipExists = jest.fn<Promise<boolean>, [string]>();
jest.mock("@/lib/api/previews", () => ({
  ...jest.requireActual("@/lib/api/previews"),
  prepareFullPreview: (song: { title: string }) => mockPrepareFullPreview(song),
  clipExists: (url: string) => mockClipExists(url),
}));

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { fetch } from "expo/fetch";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { queryClient } from "@/lib/query-client";
import { authKeys } from "@/lib/query-keys";
import { setAuthToken, setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import {
  addToQueue,
  failPreview,
  forgetQueue,
  holdPlayback,
  moveInQueue,
  next,
  onConversionFailed,
  onMissingFile,
  onSourceFailed,
  onPlaybackStateChange,
  onPreviewLoading,
  onPreviewMissing,
  onProgress,
  onTrackStarted,
  pause,
  playNextInQueue,
  previous,
  playAlbumFromTrack,
  refreshQueueHeaders,
  refreshQueueUrls,
  removeFromQueue,
  removeLibraryTrackFromQueue,
  playInPlaceOfQueue,
  playItem,
  playOwnedCopy,
  playQueueFrom,
  playQueueItem,
  resume,
  resumeAfterHold,
  returnToQueue,
  seekTo,
  setQueuedAlbumCovers,
  setRepeatMode,
  setShuffle,
  useCurrentTrack,
  useNextTrack,
  usePlaybackState,
  usePlayerModes,
  useQueue,
} from "@/lib/player/player";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import { forgetPreviewSources } from "@/lib/player/preview-sources";
import type { LibraryQueueTrack, Track } from "@/lib/types/library";
import {
  resetFileSystem,
  writeFakeFile,
} from "@/test-support/expo-file-system";
import {
  collectionPlayerContext,
  previewPlayerTrack,
  type PlayerTrack,
} from "@/lib/player/track-item";
import { usePlaylistPlays } from "@/lib/playlist-plays";
import { Equalizer, PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const mockFetch = fetch as jest.MockedFunction<typeof fetch>;
const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const equalizer = Equalizer as jest.Mocked<typeof Equalizer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

function track(overrides: Partial<Track> = {}): Track {
  return {
    id: "77",
    mbid: "mb-track",
    trackName: "Everything In Its Right Place",
    title: "Everything In Its Right Place",
    trackNumber: 1,
    hasFile: true,
    size: 9_000_000,
    quality: "FLAC",
    streamPath: "/library/canonical-stream/12/77",
    streamFormat: "flac",
    available: true,
    ...overrides,
  };
}

const album = {
  albumTitle: "Kid A",
  artistName: "Radiohead",
  coverPath: null,
  artworkUrl: "https://art.example/kid-a.jpg",
  albumMbid: "album-mb-1",
  artistMbid: "artist-mb-1",
};

type EngineState = Awaited<ReturnType<typeof TrackPlayer.getState>>;

function playerState(overrides: Partial<EngineState> = {}): EngineState {
  return {
    currentTrack: null,
    currentPosition: 0,
    totalDuration: 240,
    currentState: "playing",
    currentPlaylistId: "playlist-1",
    currentIndex: 1,
    currentPlayingType: "playlist",
    ...overrides,
  };
}

const clip = {
  id: "preview-9",
  title: "Idioteque",
  artist: "Radiohead",
  album: "Kid A",
  duration: 0,
  url: "https://preview.example/9.mp3",
  artwork: null,
};

/**
 * The engine asking for a track's source, as the facade registered it. Set
 * before the first play configures the engine; clearAllMocks keeps it.
 */
let engineNeedsUrls: Parameters<typeof player.onTracksNeedUpdate>[0];

beforeAll(() => {
  player.onTracksNeedUpdate.mockImplementation((callback) => {
    engineNeedsUrls = callback;
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  setBaseUrl("https://test.example");
  setAuthToken("test-token-123");
  queue.createPlaylist.mockResolvedValue("playlist-1");
});

describe("playAlbumFromTrack", () => {
  it("queues the whole album in order and starts at the tapped track", async () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
      track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
      track({ id: "73", trackNumber: 3, streamPath: "/stream/12/73" }),
    ];

    await expect(
      playAlbumFromTrack(albumTracks, albumTracks[1], album),
    ).resolves.toBe(true);

    // The notification is what drives the lock screen and headset buttons.
    expect(player.configure).toHaveBeenCalledWith(
      expect.objectContaining({ showInNotification: true }),
    );
    // The whole album enters the queue in order — not just the remainder —
    // so previous can walk back past the tapped track and repeat-all cycles
    // the full album.
    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      expect.objectContaining({ id: "71" }),
      expect.objectContaining({ id: "72" }),
      expect.objectContaining({ id: "73" }),
    ]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
    // Another start after the load would play the track from the top again.
    expect(player.playSong).not.toHaveBeenCalled();
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it("streams the tapped track at the Wi-Fi profile and leaves the rest to convert when they play", async () => {
    setPlaybackSettings({
      transcoding: {
        ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
        wifi: { format: "mp3", kbps: 96, losslessOnly: true },
      },
    });
    const first = track({
      streamPath: "/library/stream/12/77",
      bitrateKbps: 700,
    });
    const second = track({
      id: "78",
      identityKey: "recording:next",
      bitrateKbps: 900,
    });

    try {
      await playAlbumFromTrack([first, second], first, album);
      expect(queue.addTracksToPlaylist).toHaveBeenLastCalledWith("playlist-1", [
        expect.objectContaining({
          url: "https://test.example/api/library/stream/12/77?format=mp3&maxBitRate=96&token=test-token-123",
        }),
        expect.objectContaining({ url: "" }),
      ]);
    } finally {
      setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    }
  });
  it("streams ALAC from Aurral's FLAC copy on Android, which can't decode ALAC", async () => {
    const alac = { quality: "ALAC", streamFormat: "m4a" };
    const albumTracks = [
      track({ id: "71", streamPath: "/library/stream/12/71", ...alac }),
      track({ id: "72", streamPath: "/library/stream/12/72", ...alac }),
      track({
        id: "73",
        streamPath: "/library/stream/12/73",
        quality: "MPEG 1 Layer 3",
        streamFormat: "mp3",
      }),
    ];

    await playAlbumFromTrack(albumTracks, albumTracks[0], album);

    const stream = (id: string, flacCopy: boolean) =>
      `https://test.example/api/library/stream/12/${id}?` +
      `${flacCopy ? "format=flac&" : ""}token=test-token-123`;
    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      expect.objectContaining({ id: "71", url: stream("71", IS_ANDROID) }),
      expect.objectContaining({ id: "72", url: stream("72", IS_ANDROID) }),
      expect.objectContaining({ id: "73", url: stream("73", false) }),
    ]);
  });

  it.each([
    ["lists", true],
    ["doesn't list", false],
  ])(
    "streams originals as Aurral's MP4 copies on iOS when the server %s streamMp4",
    async (_, listed) => {
      const health = authKeys.health("https://test.example");
      queryClient.setQueryData(health, {
        api: { version: 2, features: listed ? ["streamMp4"] : [] },
      });
      try {
        await playAlbumFromTrack(
          [
            track({
              id: "71",
              streamPath: "/library/stream/12/71",
              quality: "FLAC",
              streamFormat: "flac",
            }),
            track({
              id: "72",
              streamPath: "/library/stream/12/72",
              quality: "MPEG 1 Layer 3",
              streamFormat: "mp3",
            }),
          ],
          track({ id: "71" }),
          album,
        );
      } finally {
        queryClient.removeQueries({ queryKey: health });
      }

      // A FLAC's copy seeks exactly, and any other file comes back as stored.
      const copies = IS_IOS && listed;
      const url = (id: string) =>
        `https://test.example/api/library/stream/12/${id}?` +
        `${copies ? "format=mp4&" : ""}token=test-token-123`;
      const [, queued] = queue.addTracksToPlaylist.mock.calls[0];
      expect(queued.map(({ id, url }) => [id, url])).toEqual([
        ["71", url("71")],
        ["72", url("72")],
      ]);
      // It seeks by byte range, not by restarting like a conversion.
      expect(queued[0].extraPayload?.pocketSeeksByTimeOffset).toBeUndefined();
    },
  );

  it("keeps tracks without a file out of the queue", async () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
      track({ id: "72", trackNumber: 2, streamPath: null, hasFile: false }),
      track({ id: "73", trackNumber: 3, streamPath: "/stream/12/73" }),
    ];

    await expect(
      playAlbumFromTrack(albumTracks, albumTracks[0], album),
    ).resolves.toBe(true);

    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      expect.objectContaining({ id: "71" }),
      expect.objectContaining({ id: "73" }),
    ]);
  });

  it("queues just the tapped track when the list does not contain it", async () => {
    // A stale or still-loading track list must not fail the play: the engine
    // refuses to start a track that is not in the playlist.
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
    ];
    const tapped = track({
      id: "99",
      trackNumber: 9,
      streamPath: "/stream/12/99",
    });

    await expect(playAlbumFromTrack(albumTracks, tapped, album)).resolves.toBe(
      true,
    );

    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      expect.objectContaining({ id: "99" }),
    ]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 0);
  });

  it("leaves the engine alone when the tapped track has no file", async () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: null, hasFile: false }),
      track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
    ];

    await expect(
      playAlbumFromTrack(albumTracks, albumTracks[0], album),
    ).resolves.toBe(false);

    expect(queue.createPlaylist).not.toHaveBeenCalled();
    expect(player.play).not.toHaveBeenCalled();
  });
});

describe("custom headers", () => {
  const PROXY = { "CF-Access-Client-Id": "id.access" };
  const serverAlbum = { ...album, coverPath: "/api/library/albums/12/cover" };

  afterEach(() => setCustomHeaders({}));

  it("go with a server track's stream and cover, and never with a Deezer clip", async () => {
    setCustomHeaders(PROXY);

    await playAlbumFromTrack([track()], track(), serverAlbum);
    expect(queue.addTracksToPlaylist).toHaveBeenLastCalledWith("playlist-1", [
      expect.objectContaining({
        extraPayload: { headers: PROXY, artworkHeaders: PROXY },
      }),
    ]);

    await playItem(clip);
    const [clipTrack] = queue.addTracksToPlaylist.mock.lastCall![1];
    expect(clipTrack).not.toHaveProperty("extraPayload");
  });

  it("reach tracks already queued when they change", async () => {
    setCustomHeaders(PROXY);
    const albumTracks = [
      track({ id: "71", streamPath: "/stream/12/71" }),
      track({ id: "72", streamPath: "/stream/12/72" }),
    ];
    await playAlbumFromTrack(albumTracks, albumTracks[0], serverAlbum);

    const rotated = { "CF-Access-Client-Id": "rotated.access" };
    setCustomHeaders(rotated);
    await refreshQueueHeaders();

    const payload = { headers: rotated, artworkHeaders: rotated };
    expect(player.updateTracks).toHaveBeenCalledWith([
      expect.objectContaining({ id: "71", extraPayload: payload }),
      expect.objectContaining({ id: "72", extraPayload: payload }),
    ]);
  });
});

describe("playItem", () => {
  it("plays a preview clip through the same engine", async () => {
    await playItem(clip);

    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      clip,
    ]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 0);
  });

  it("keeps rapid plays in order, so the last tap wins", async () => {
    // Taps are not awaited by the UI. Without serialization two overlapping
    // plays interleave: one adds its track to the other's playlist, or plays
    // against a playlist that was just deleted — and the first tap can finish
    // last, ending playback on the wrong track.
    let resolveFirst!: (id: string) => void;
    queue.createPlaylist
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce("playlist-2");

    const first = playItem(clip);
    const second = playItem({ ...clip, id: "clip-2" });
    await new Promise((resolve) => setImmediate(resolve));
    resolveFirst("playlist-1");
    await Promise.all([first, second]);

    expect(queue.addTracksToPlaylist).toHaveBeenNthCalledWith(1, "playlist-1", [
      expect.objectContaining({ id: "preview-9" }),
    ]);
    expect(queue.addTracksToPlaylist).toHaveBeenNthCalledWith(2, "playlist-2", [
      expect.objectContaining({ id: "clip-2" }),
    ]);
    expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-2", 0);
  });

  it("replaces what is playing rather than stacking playlists", async () => {
    // One engine holds one thing, so a clip and a library track cannot sound
    // at the same time. Starting either one ends the other.
    await playItem(clip);
    queue.createPlaylist.mockResolvedValue("playlist-2");

    await playAlbumFromTrack([track()], track(), album);

    expect(queue.deletePlaylist).toHaveBeenCalledWith("playlist-1");
    expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-2", 0);
  });
});

describe("transport", () => {
  it("pauses the engine", async () => {
    await pause();

    expect(player.pause).toHaveBeenCalledTimes(1);
  });

  it("resumes the engine", async () => {
    await resume();

    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it("advances to the next queued track", async () => {
    await next();

    expect(player.skipToNext).toHaveBeenCalledTimes(1);
  });

  it("goes back one track when the current one just started", async () => {
    player.getState.mockResolvedValue(playerState({ currentPosition: 1 }));

    await previous();

    expect(player.skipToPrevious).toHaveBeenCalledTimes(1);
    expect(player.seek).not.toHaveBeenCalled();
  });

  it("restarts the current track after three seconds of playback", async () => {
    player.getState.mockResolvedValue(playerState({ currentPosition: 10 }));

    await previous();

    expect(player.seek).toHaveBeenCalledWith(0);
    expect(player.skipToPrevious).not.toHaveBeenCalled();
  });

  it.each([
    ["off", "off"],
    ["all", "Playlist"],
    ["one", "track"],
  ] as const)("repeat %s puts the engine in %s mode", async (mode, engine) => {
    await setRepeatMode(mode);

    expect(player.setRepeatMode).toHaveBeenCalledWith(engine);
  });

  it("seeks within the current track", async () => {
    await seekTo(87);

    expect(player.seek).toHaveBeenCalledWith(87);
  });

  it("jumps to a queued track inside the current playlist", async () => {
    await playItem(clip);

    await playQueueItem("preview-9");

    // The queue stays as it is — no playlist rebuild, just a jump.
    expect(queue.createPlaylist).toHaveBeenCalledTimes(1);
    expect(player.playSong).toHaveBeenLastCalledWith("preview-9", "playlist-1");
    expect(player.play).toHaveBeenCalledTimes(2);
  });
});

describe("shuffle", () => {
  // Twelve tracks: one already played, one current, ten upcoming. Ten because
  // the shuffle is genuinely random — the odds of it reproducing the album
  // order (a false failure below) are 1 in 10!, about one in 3.6 million.
  const albumIds = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const albumTracks = albumIds.map((id) =>
    track({ id, trackNumber: Number(id), streamPath: `/stream/12/${id}` }),
  );

  // A stateful stand-in for the engine playlist, so the tests assert on the
  // order the queue ends up in — not on which reorder calls produced it.
  let playlistIds: string[] = [];

  beforeEach(async () => {
    playlistIds = [];
    queue.addTracksToPlaylist.mockImplementation((_, tracks) => {
      // Each play builds a fresh playlist, so arrival replaces the old order.
      playlistIds = tracks.map((t) => t.id);
      return Promise.resolve();
    });
    queue.reorderTrackInPlaylist.mockImplementation((_, trackId, newIndex) => {
      playlistIds.splice(playlistIds.indexOf(trackId), 1);
      playlistIds.splice(newIndex, 0, trackId);
      return Promise.resolve();
    });

    await playAlbumFromTrack(albumTracks, albumTracks[1], album);
    // Track "2" is playing: "1" has been heard, "3" through "12" are upcoming.
    player.getState.mockResolvedValue(
      playerState({ currentTrack: { ...clip, id: "2" }, currentIndex: 1 }),
    );
  });

  it("randomizes the upcoming order and leaves the current track alone", async () => {
    await setShuffle(true);

    expect(playlistIds.slice(0, 2)).toEqual(["1", "2"]);
    expect([...playlistIds].sort()).toEqual([...albumIds].sort());
    expect(playlistIds.slice(2)).not.toEqual(albumIds.slice(2));
  });

  it("restores the original order on unshuffle", async () => {
    await setShuffle(true);

    await setShuffle(false);

    expect(playlistIds).toEqual(albumIds);
  });

  it("keeps shuffle on when a new play rebuilds the queue", async () => {
    await setShuffle(true);

    await playAlbumFromTrack(albumTracks, albumTracks[0], album);

    expect(playlistIds[0]).toBe("1");
    expect([...playlistIds].sort()).toEqual([...albumIds].sort());
    expect(playlistIds.slice(1)).not.toEqual(albumIds.slice(1));

    // And unshuffle still restores the new queue's album order.
    await setShuffle(false);
    expect(playlistIds).toEqual(albumIds);
  });

  it("turns shuffle off for a play that asks, without reordering the old queue first", async () => {
    await setShuffle(true);
    queue.reorderTrackInPlaylist.mockClear();

    await playAlbumFromTrack(albumTracks, albumTracks[0], album, {
      shuffle: false,
    });

    expect(playlistIds).toEqual(albumIds);
    expect(queue.reorderTrackInPlaylist).not.toHaveBeenCalled();
    // Off for the plays after it too.
    await playAlbumFromTrack(albumTracks, albumTracks[1], album);
    expect(playlistIds).toEqual(albumIds);
  });

  it("turns shuffle on for a play that asks, with every track after the started one", async () => {
    await setShuffle(false);

    await playAlbumFromTrack(albumTracks, albumTracks[7], album, {
      shuffle: true,
    });

    // The tracks before "8" in the album come after it too, not behind it as
    // if already heard.
    expect(playlistIds[0]).toBe("8");
    expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 0);
    expect([...playlistIds].sort()).toEqual([...albumIds].sort());
    expect(playlistIds.slice(1)).not.toEqual(
      albumIds.filter((id) => id !== "8"),
    );
  });

  it("leaves shuffle alone when the play can't start", async () => {
    await setShuffle(true);

    const started = await playAlbumFromTrack(
      albumTracks,
      track({ id: "99", streamPath: null }),
      album,
      { shuffle: false },
    );

    expect(started).toBe(false);
    await playAlbumFromTrack(albumTracks, albumTracks[0], album);
    expect(playlistIds.slice(1)).not.toEqual(albumIds.slice(1));
  });
});

describe("queue edits", () => {
  const albumTracks = [
    track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
    track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
    track({ id: "73", trackNumber: 3, streamPath: "/stream/12/73" }),
  ];
  const otherAlbum = {
    ...album,
    albumTitle: "Amnesiac",
    albumMbid: "album-mb-2",
  };
  const otherTracks = [
    track({ id: "81", trackNumber: 1, streamPath: "/stream/13/81" }),
    track({ id: "82", trackNumber: 2, streamPath: "/stream/13/82" }),
  ];

  // A stateful stand-in for the engine playlist, indexed inserts included,
  // so the tests assert on the order the queue ends up in.
  let playlistIds: string[] = [];

  beforeEach(async () => {
    playlistIds = [];
    queue.createPlaylist.mockImplementation(() => {
      playlistIds = [];
      return Promise.resolve("playlist-1");
    });
    queue.addTracksToPlaylist.mockImplementation((_, tracks, index) => {
      const ids = tracks.map((t) => t.id);
      playlistIds.splice(index ?? playlistIds.length, 0, ...ids);
      return Promise.resolve();
    });
    queue.reorderTrackInPlaylist.mockImplementation((_, trackId, newIndex) => {
      playlistIds.splice(playlistIds.indexOf(trackId), 1);
      playlistIds.splice(newIndex, 0, trackId);
      return Promise.resolve();
    });

    // Track "72" is current: replaceAndPlay shows the started track itself.
    await playAlbumFromTrack(albumTracks, albumTracks[1], album, {
      shuffle: false,
    });
    player.getState.mockResolvedValue(
      playerState({ currentTrack: { ...clip, id: "72" }, currentIndex: 1 }),
    );
  });

  afterEach(() => forgetQueue());

  it("playNextInQueue inserts right after the current track", async () => {
    await expect(playNextInQueue(otherTracks, otherAlbum)).resolves.toBe(2);

    expect(playlistIds).toEqual(["71", "72", "81", "82", "73"]);
  });

  it("playNextInQueue queues a copy of a song already queued, the playing one included", async () => {
    const picks = [albumTracks[1], albumTracks[0]];

    await expect(playNextInQueue(picks, album)).resolves.toBe(2);

    expect(playlistIds).toEqual(["71", "72", "72#2", "71#2", "73"]);
  });

  it("plays added songs before the rest of the album, the last added last", async () => {
    await expect(addToQueue([otherTracks[0]], otherAlbum)).resolves.toBe(1);
    await addToQueue([otherTracks[1]], otherAlbum);

    expect(playlistIds).toEqual(["71", "72", "81", "82", "73"]);
  });

  it("addToQueue queues a copy of a song already queued", async () => {
    const mixed = [
      track({ id: "73", trackNumber: 3, streamPath: "/stream/12/73" }),
      otherTracks[0],
    ];

    await expect(addToQueue(mixed, otherAlbum)).resolves.toBe(2);

    expect(playlistIds).toEqual(["71", "72", "73#2", "81", "73"]);
  });

  it("returns zero and leaves the engine alone when nothing is playable", async () => {
    const unplayable = [
      track({ id: "90", streamPath: null, hasFile: false, available: false }),
    ];
    queue.addTracksToPlaylist.mockClear();

    await expect(addToQueue(unplayable, otherAlbum)).resolves.toBe(0);

    expect(queue.addTracksToPlaylist).not.toHaveBeenCalled();
    expect(playlistIds).toEqual(["71", "72", "73"]);
  });

  it("starts a fresh play when nothing is queued", async () => {
    await forgetQueue();

    await expect(playNextInQueue(otherTracks, otherAlbum)).resolves.toBe(2);

    expect(playlistIds).toEqual(["81", "82"]);
    expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 0);
  });

  it("keeps a play-next insertion in place after unshuffle", async () => {
    await setShuffle(true);
    await playNextInQueue(otherTracks, otherAlbum);

    await setShuffle(false);

    // The original order holds the insertion right after the track that was
    // current when it happened.
    expect(playlistIds).toEqual(["71", "72", "81", "82", "73"]);
  });

  it("moveInQueue moves an upcoming song before another, or to the end", async () => {
    await addToQueue(otherTracks, otherAlbum);

    await moveInQueue("82", "81", "added");
    expect(playlistIds).toEqual(["71", "72", "82", "81", "73"]);

    await moveInQueue("82", null, "source");
    expect(playlistIds).toEqual(["71", "72", "81", "73", "82"]);
  });

  it("moveInQueue leaves the playing song and the ones before it in place", async () => {
    queue.reorderTrackInPlaylist.mockClear();

    await moveInQueue("72", null, "source");
    await moveInQueue("73", "71", "source");

    expect(queue.reorderTrackInPlaylist).not.toHaveBeenCalled();
    expect(playlistIds).toEqual(["71", "72", "73"]);
  });

  it("keeps a move made without shuffle through shuffle and unshuffle", async () => {
    await addToQueue(otherTracks, otherAlbum);
    await moveInQueue("82", null, "source");

    await setShuffle(true);
    await setShuffle(false);

    expect(playlistIds).toEqual(["71", "72", "81", "73", "82"]);
  });

  it("removeFromQueue takes out one copy of a song and leaves playback alone", async () => {
    await addToQueue([albumTracks[0]], album);
    queue.removeTracksFromPlaylist.mockImplementation((_, ids) => {
      playlistIds = playlistIds.filter((id) => !ids.includes(id));
      return Promise.resolve();
    });
    player.playSong.mockClear();

    await removeFromQueue(["71#2"]);

    expect(playlistIds).toEqual(["71", "72", "73"]);
    expect(player.playSong).not.toHaveBeenCalled();
  });
});

describe("playback events", () => {
  // The facade wires itself into the engine's callback manager once, on the
  // first subscription. Capturing what it registered lets the tests play the
  // engine's part. beforeAll runs before the clearAllMocks in the root
  // beforeEach, so the registration calls are still recorded here.
  let engine: {
    trackChange: Parameters<typeof manager.subscribeToTrackChange>[0];
    progress: Parameters<typeof manager.subscribeToPlaybackProgressChange>[0];
    stateChange: Parameters<typeof manager.subscribeToPlaybackState>[0];
  };

  beforeAll(() => {
    onTrackStarted(() => {})();
    // The facade wires once per module. If an earlier subscription beat this
    // one, clearAllMocks already wiped the calls and the captures below would
    // throw a bare TypeError — fail with the cause instead.
    expect(manager.subscribeToTrackChange).toHaveBeenCalledTimes(1);
    engine = {
      trackChange: manager.subscribeToTrackChange.mock.calls[0][0],
      progress: manager.subscribeToPlaybackProgressChange.mock.calls[0][0],
      stateChange: manager.subscribeToPlaybackState.mock.calls[0][0],
    };
  });

  it("still names a saved copy the engine plays when Always Play Saved Copies goes off", async () => {
    const saved = track({
      id: "71",
      streamPath: "/library/stream/12/71",
      bitrateKbps: 900,
    });
    const copy = "/files/71_aac-192.aac";
    mockSavedFiles.set("71", copy);
    mockSavedTranscodes.set("71", { format: "aac", kbps: 192 });
    mockSavedQualities.set("71", { audioFormat: "AAC", bitrateKbps: 192 });
    const { result, unmount } = await renderHook(() => useCurrentTrack());
    try {
      await act(() => playAlbumFromTrack([saved], saved, album));
      await act(async () =>
        setPlaybackSettings({
          transcoding: {
            ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
            playSavedCopies: false,
          },
        }),
      );

      // The engine reports the track again, still on the saved copy.
      await act(async () => {
        engine.trackChange({ ...clip, id: "71", url: copy }, "skip");
      });

      expect(result.current).toEqual(
        expect.objectContaining({ id: "71", audioFormat: "AAC" }),
      );
      expect(result.current?.savedCopyUnused).toBeUndefined();
    } finally {
      mockSavedFiles.clear();
      mockSavedTranscodes.clear();
      mockSavedQualities.clear();
      await act(async () => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));
      await unmount();
    }
  });

  it("selects a new source for later tracks when the connection becomes metered", async () => {
    const { unmount } = await renderHook(() => useCurrentTrack());
    await act(async () =>
      setPlaybackSettings({
        transcoding: {
          ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
          cellular: { format: "aac", kbps: 64, losslessOnly: false },
        },
      }),
    );
    const first = track({ identityKey: "recording:one", bitrateKbps: 700 });
    const second = track({
      id: "78",
      identityKey: "recording:two",
      bitrateKbps: 900,
    });
    try {
      await act(async () => {
        await playAlbumFromTrack([first, second], first, album);
      });
      await act(async () => {
        mockMetered = true;
        mockMeteredListeners.forEach((listener) => listener());
      });
      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: "78",
          url: "",
          extraPayload: expect.objectContaining({ pocketDeferredUrl: true }),
        }),
      ]);
    } finally {
      await act(async () => {
        mockMetered = false;
        setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
      });
      await unmount();
    }
  });

  describe("when a new token replaces the queue's URLs", () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
      track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
    ];

    /** The engine playing track 72, this far in. */
    async function listenTo72(position: number) {
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[1], album);
      engine.trackChange({ ...clip, id: "72" }, "user_action");
      engine.progress(position, 240, false);
      jest.clearAllMocks();
      setAuthToken("new-token");
    }

    it("keeps playing, and goes back to its place once the track is ready", async () => {
      await listenTo72(42);
      engine.stateChange("playing", undefined);

      await refreshQueueUrls();
      expect(player.play).toHaveBeenCalledTimes(1);
      player.seek.mockClear();

      // The engine ignored the seek it got while the track was loading.
      engine.progress(0, 240, false);
      expect(player.seek).toHaveBeenCalledTimes(1);
      expect(player.seek).toHaveBeenCalledWith(42);

      // Once only: repeat-one coming back around must not jump to 42 again.
      engine.progress(1, 240, false);
      expect(player.seek).toHaveBeenCalledTimes(1);
    });

    it("leaves a rebuilt track alone when the engine kept its place", async () => {
      await listenTo72(42);
      engine.stateChange("playing", undefined);

      await refreshQueueUrls();
      player.seek.mockClear();
      engine.progress(42, 240, false);

      expect(player.seek).not.toHaveBeenCalled();
    });

    it("lets a seek by the listener win over the rebuilt track's place", async () => {
      await listenTo72(42);
      engine.stateChange("playing", undefined);

      await refreshQueueUrls();
      await seekTo(100);
      player.seek.mockClear();
      engine.progress(100, 240, false);

      expect(player.seek).not.toHaveBeenCalled();
    });

    it("stays paused at the same place", async () => {
      await listenTo72(42);
      engine.stateChange("paused", undefined);

      await refreshQueueUrls();

      expect(player.play).not.toHaveBeenCalled();
      player.seek.mockClear();

      // Like a restored queue: the place is asked for again on play, when the
      // track is ready, and not by a report that arrives while it sits paused.
      engine.progress(0, 240, false);
      expect(player.seek).not.toHaveBeenCalled();
      await resume();
      expect(player.seek).toHaveBeenCalledWith(42);
      expect(player.play).toHaveBeenCalledTimes(1);
    });

    // Listening time belongs to the play in progress, so the rebuilt track
    // must not reset it, even when the track was about to end.
    it("carries on the same play instead of starting one", async () => {
      await listenTo72(239);
      engine.stateChange("playing", undefined);
      const started: string[] = [];
      const unsubscribe = onTrackStarted((item) => started.push(item.id));

      // The old stream's last report, then the rebuilt playlist's track, which
      // is the same one.
      queue.loadPlaylist.mockImplementationOnce(async () => {
        engine.progress(239, 240, false);
        engine.trackChange({ ...clip, id: "72" }, "skip");
      });

      await refreshQueueUrls();
      engine.progress(0, 240, false);
      engine.progress(239, 240, true);

      expect(started).toEqual([]);
      unsubscribe();
    });

    it("isn't thrown off its place by a report from the old stream", async () => {
      await listenTo72(42);
      engine.stateChange("playing", undefined);
      queue.addTracksToPlaylist.mockImplementationOnce(async () => {
        engine.progress(43, 240, false);
      });

      await refreshQueueUrls();
      player.seek.mockClear();
      engine.progress(0, 240, false);

      expect(player.seek).toHaveBeenCalledWith(42);
    });

    it("starts a queue that played out from the top of its last track", async () => {
      await listenTo72(240);
      engine.stateChange("stopped", "end");

      await refreshQueueUrls();

      expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
      expect(player.seek).not.toHaveBeenCalled();
    });

    it("can still play after a rebuild that failed partway", async () => {
      await listenTo72(42);
      queue.createPlaylist.mockRejectedValueOnce(new Error("engine said no"));

      await expect(refreshQueueUrls()).rejects.toThrow("engine said no");
      queue.deletePlaylist.mockClear();
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);

      // The rebuild already deleted the old one.
      expect(queue.deletePlaylist).not.toHaveBeenCalled();
      expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 0);
      expect(player.play).toHaveBeenCalled();
    });
  });

  it("asks for tracks to be fetched ahead only while one plays", async () => {
    await forgetQueue();
    await playAlbumFromTrack([track()], track(), album);
    const lastIsPlaying = () => mockSetPrefetchWindow.mock.calls.at(-1)?.[2];
    expect(lastIsPlaying()).toBe(false);

    engine.stateChange("playing", undefined);
    expect(lastIsPlaying()).toBe(true);

    engine.stateChange("paused", undefined);
    expect(lastIsPlaying()).toBe(false);
  });

  it("emits track-started when the engine moves onto a track", () => {
    const started: string[] = [];
    const unsubscribe = onTrackStarted((track) => started.push(track.id));

    engine.trackChange({ ...clip, id: "42" }, "user_action");

    expect(started).toEqual(["42"]);
    unsubscribe();
  });

  it("starts a copy of a song as that copy, not as the song's first place", async () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
      track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
    ];
    await playAlbumFromTrack(albumTracks, albumTracks[0], album, {
      shuffle: false,
    });
    await playNextInQueue([albumTracks[0]], album);
    const started: PlayerTrack[] = [];
    const unsubscribe = onTrackStarted((track) => started.push(track));

    engine.trackChange({ ...clip, id: "71#2" }, "skip");
    unsubscribe();

    // The song's own id still reports the play; the copy's says where it is.
    expect(started).toEqual([
      expect.objectContaining({ id: "71", queueId: "71#2" }),
    ]);
    // Next from the copy is the track after it, not the one after "71".
    queue.addTracksToPlaylist.mockClear();
    await playNextInQueue([albumTracks[1]], album);
    expect(queue.addTracksToPlaylist).toHaveBeenLastCalledWith(
      "playlist-1",
      [expect.objectContaining({ id: "72#2" })],
      2,
    );
  });

  it("emits each playback state the engine reports", () => {
    const states: string[] = [];
    const unsubscribe = onPlaybackStateChange((state) => states.push(state));

    engine.stateChange("playing", undefined);
    engine.stateChange("paused", undefined);
    unsubscribe();
    engine.stateChange("playing", undefined);

    expect(states).toEqual(["playing", "paused"]);
  });

  it("keeps showing the started track while the album loads", async () => {
    const albumTracks = [
      track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
      track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
      track({ id: "73", trackNumber: 3, streamPath: "/stream/12/73" }),
    ];
    // Given no index, the engine loads from the top and reports the first
    // track. The load holds here so the screen renders what that event left.
    let finishLoad!: () => void;
    queue.loadPlaylist.mockImplementationOnce((_, index = 0) => {
      engine.trackChange({ ...clip, id: albumTracks[index].id }, "skip");
      return new Promise((resolve) => {
        finishLoad = resolve;
      });
    });
    const { result } = await renderHook(useCurrentTrack);

    let play!: Promise<boolean>;
    await act(async () => {
      play = playAlbumFromTrack(albumTracks, albumTracks[2], album);
      await new Promise((resolve) => setImmediate(resolve));
    });

    expect(result.current?.id).toBe("73");

    await act(async () => {
      finishLoad();
      await play;
    });
  });

  it("emits progress against the track that is playing", () => {
    const seen: unknown[] = [];
    const unsubscribe = onProgress((progress) => seen.push(progress));

    engine.trackChange({ ...clip, id: "42" }, "user_action");
    engine.progress(30, 240, undefined);
    engine.progress(90, 240, true);

    expect(seen).toEqual([
      {
        track: expect.objectContaining({ id: "42" }),
        position: 30,
        duration: 240,
        seeked: false,
      },
      {
        track: expect.objectContaining({ id: "42" }),
        position: 90,
        duration: 240,
        seeked: true,
      },
    ]);
    unsubscribe();
  });

  describe("on repeat-one", () => {
    beforeEach(() => setRepeatMode("one"));
    afterEach(() => setRepeatMode("off"));

    // Repeat-one stays on the track, so no track change reports the new start.
    it.each([
      { engineReport: "an unflagged fall from the end", from: 239.5 },
      { engineReport: "a seek flag from the end", from: 239.5, flag: true },
      { engineReport: "a fall short of an estimated end", from: 230 },
    ])(
      "emits track-started when the track loops with $engineReport",
      ({ from, flag }) => {
        const started: string[] = [];
        const unsubscribe = onTrackStarted((track) => started.push(track.id));

        engine.trackChange({ ...clip, id: "42" }, "user_action");
        engine.progress(from, 240, undefined);
        engine.progress(0.4, 240, flag);

        expect(started).toEqual(["42", "42"]);
        unsubscribe();
      },
    );

    it.each([
      { seekBack: "to the start", to: 0, flag: true },
      { seekBack: "elsewhere, unflagged", to: 60 },
    ])(
      "does not emit track-started for a seek back $seekBack",
      ({ to, flag }) => {
        const started: string[] = [];
        const unsubscribe = onTrackStarted((track) => started.push(track.id));

        engine.trackChange({ ...clip, id: "42" }, "user_action");
        engine.progress(120, 240, undefined);
        engine.progress(to, 240, flag);

        expect(started).toEqual(["42"]);
        unsubscribe();
      },
    );
  });

  it("does not emit track-started for a seek back from the end without a repeat", () => {
    const started: string[] = [];
    const unsubscribe = onTrackStarted((track) => started.push(track.id));

    engine.trackChange({ ...clip, id: "42" }, "user_action");
    engine.progress(239.5, 240, undefined);
    engine.progress(0, 240, true);

    expect(started).toEqual(["42"]);
    unsubscribe();
  });

  describe("a clip in the queue's place", () => {
    const albumTracks = ["71", "72", "73"].map((id, index) =>
      track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
    );
    const review = { ...clip, id: "review-job-1" };

    afterEach(() => forgetQueue());

    async function settle() {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    /** 42 seconds into 72, playing. */
    async function listenTo72() {
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[1], album);
      engine.trackChange({ ...clip, id: "72" }, "user_action");
      engine.stateChange("playing", undefined);
      engine.progress(42, 240, undefined);
    }

    /** The clip in 72's place, playing. */
    async function setAside72() {
      await listenTo72();
      await playInPlaceOfQueue(review);
      engine.trackChange(review, "user_action");
      engine.stateChange("playing", undefined);
      jest.clearAllMocks();
    }

    function expectQueueBack() {
      expect(queue.addTracksToPlaylist).toHaveBeenLastCalledWith("playlist-1", [
        expect.objectContaining({ id: "71" }),
        expect.objectContaining({ id: "72" }),
        expect.objectContaining({ id: "73" }),
      ]);
      expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 1);
      expect(player.seek).toHaveBeenLastCalledWith(42);
    }

    it.each([
      ["returnToQueue names it", () => returnToQueue("review-job-1")],
      ["it ends", () => engine.stateChange("stopped", "end")],
      ["it fails", () => engine.stateChange("stopped", "error")],
    ])(
      "gives the queue back paused where it was when %s",
      async (_, endClip) => {
        await setAside72();
        const { result, unmount } = await renderHook(() => useCurrentTrack());

        await act(async () => {
          await endClip();
          await settle();
        });

        expectQueueBack();
        expect(player.play).not.toHaveBeenCalled();
        // Paused for sure, even if the engine was still set to play the clip.
        expect(player.pause.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
          queue.loadPlaylist.mock.invocationCallOrder.at(-1)!,
        );
        expect(result.current?.id).toBe("72");
        await unmount();
      },
    );

    it("gives the queue back when the clip fails before the engine has started it", async () => {
      await listenTo72();
      player.play.mockImplementationOnce(async () => {
        engine.trackChange(review, "user_action");
        engine.stateChange("stopped", "error");
      });

      await playInPlaceOfQueue(review);
      await settle();

      expectQueueBack();
    });

    it("plays the queue on from Next", async () => {
      await setAside72();

      await next();

      expectQueueBack();
      expect(player.play).toHaveBeenCalled();
      expect(player.skipToNext).not.toHaveBeenCalled();
    });

    it("keeps the queue the first clip set aside when a second takes its place", async () => {
      await setAside72();
      await playInPlaceOfQueue({ ...clip, id: "review-job-2" });

      await returnToQueue("review-job-2");

      expectQueueBack();
    });

    it("lets the queue go once anything else plays", async () => {
      await setAside72();
      await playItem(clip);
      jest.clearAllMocks();

      await returnToQueue("review-job-1");
      await next();

      expect(queue.createPlaylist).not.toHaveBeenCalled();
      expect(player.skipToNext).toHaveBeenCalled();
    });

    it("stops and shows nothing when nothing was queued", async () => {
      await forgetQueue();
      await playInPlaceOfQueue(review);
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      expect(result.current?.id).toBe("review-job-1");

      await act(() => returnToQueue("review-job-1"));

      expect(player.pause).toHaveBeenCalled();
      expect(queue.deletePlaylist).toHaveBeenLastCalledWith("playlist-1");
      expect(result.current).toBeNull();
      await unmount();
    });

    it.each([
      ["before", true],
      ["while the clip plays", false],
    ])(
      "doesn't repeat the clip on a repeat set %s, and the queue takes it",
      async (_, before) => {
        await listenTo72();
        if (before) await setRepeatMode("all");
        await playInPlaceOfQueue(review);
        if (!before) await setRepeatMode("all");

        expect(player.setRepeatMode).toHaveBeenLastCalledWith("off");
        await returnToQueue("review-job-1");

        expect(player.setRepeatMode).toHaveBeenLastCalledWith("Playlist");
      },
    );

    it("keeps a shuffle set while the clip plays", async () => {
      await setAside72();
      const { result, unmount } = await renderHook(() => usePlayerModes());

      await act(() => setShuffle(true));
      await act(() => returnToQueue("review-job-1"));

      expect(result.current.shuffle).toBe(true);
      await unmount();
    });
  });

  describe("levelling loud tracks", () => {
    // 6 dB over the -14 LUFS target, so it plays at half amplitude.
    const LOUD = "-8";
    const HALF = 50.1;
    const albumTracks = ["71", "72", "73"].map((id, index) =>
      track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
    );
    let engineVolume = 100;
    const lateAnswers = new Map<string, () => void>();

    const idOf = (url: unknown) => String(url).split("?")[0].split("/").pop()!;

    function headResponse(lufs: string | null): any {
      return {
        ok: true,
        status: 200,
        headers: { get: () => lufs },
      };
    }

    /** A track left out gets no measurement. */
    function serveLoudness(
      lufsByTrackId: Record<string, string>,
      { late = false } = {},
    ) {
      mockFetch.mockImplementation((url, init) => {
        if (init?.method !== "HEAD") return Promise.reject(new Error("no"));
        const answer = headResponse(lufsByTrackId[idOf(url)] ?? null);
        if (!late) return Promise.resolve(answer);
        return new Promise((resolve) =>
          lateAnswers.set(idOf(url), () => resolve(answer)),
        );
      });
    }

    function askedIds() {
      return mockFetch.mock.calls
        .filter(([, init]) => init?.method === "HEAD")
        .map(([url]) => idOf(url));
    }

    async function settle() {
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    beforeEach(async () => {
      player.setVolume.mockImplementation(async (next) => {
        engineVolume = next;
      });
      await forgetQueue();
    });

    afterEach(() => {
      mockFetch.mockReset();
      lateAnswers.clear();
      mockOffline = false;
      mockSavedFiles.clear();
      mockSavedLoudness.clear();
      setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    });

    it("plays a quiet track at full volume, turns the loud one after it down as it starts, and plays one Aurral can't measure at full volume", async () => {
      serveLoudness({ "71": "-20", "72": LOUD });

      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      await settle();
      expect(engineVolume).toBe(100);

      engine.trackChange({ ...clip, id: "72" }, "user_action");
      expect(engineVolume).toBeCloseTo(HALF, 1);
      await settle();

      engine.trackChange({ ...clip, id: "73" }, "user_action");
      expect(engineVolume).toBe(100);
      // Each was asked for while the one before it played, and only once.
      expect(askedIds()).toEqual(["71", "72", "73"]);
    });

    it("levels a track by the loudness Aurral sent with it, without asking", async () => {
      serveLoudness({});

      await playAlbumFromTrack(
        [{ ...albumTracks[0], lufs: Number(LOUD) }],
        albumTracks[0],
        album,
      );
      await settle();

      expect(engineVolume).toBeCloseTo(HALF, 1);
      expect(askedIds()).toEqual([]);
    });

    it.each([
      { how: "from the queue", restart: () => playQueueItem("71") },
      {
        how: "with Previous",
        restart: () => {
          player.getState.mockResolvedValueOnce(
            playerState({ currentPosition: 30 }),
          );
          return previous();
        },
      },
    ])(
      "leaves a playing track's volume alone when its measurement lands late, and levels it once it's started again $how",
      async ({ restart }) => {
        serveLoudness({ "71": LOUD }, { late: true });
        await playAlbumFromTrack(
          albumTracks.slice(0, 1),
          albumTracks[0],
          album,
        );
        engine.trackChange({ ...clip, id: "71" }, "user_action");
        engine.stateChange("playing", undefined);

        lateAnswers.get("71")!();
        await settle();
        expect(engineVolume).toBe(100);

        await restart();
        expect(engineVolume).toBeCloseTo(HALF, 1);
      },
    );

    it("plays every track at full volume from the moment levelling is turned off", async () => {
      serveLoudness({ "71": LOUD, "72": LOUD });
      await playAlbumFromTrack(albumTracks.slice(0, 2), albumTracks[0], album);
      await settle();
      expect(engineVolume).toBeCloseTo(HALF, 1);

      setPlaybackSettings({ levelLoudTracks: false });
      expect(engineVolume).toBe(100);

      engine.trackChange({ ...clip, id: "72" }, "user_action");
      expect(engineVolume).toBe(100);
    });

    /** The boosts the engine was last given. */
    const lastBoosts = () => player.setTrackBoosts.mock.calls.at(-1)?.[0] ?? {};

    it("turns a quiet track up by its own engine boost, by at most 6 dB, from the moment Turn Up Quiet Tracks is on, and back once it's off", async () => {
      serveLoudness({ "71": "-17", "72": "-24" });
      await playAlbumFromTrack(albumTracks.slice(0, 2), albumTracks[0], album);
      await settle();
      expect(lastBoosts()).toEqual({});

      setPlaybackSettings({ turnUpQuietTracks: true });

      // 3 dB under the target, and the next one at the 6 dB cap.
      expect(lastBoosts()).toEqual({
        "71": expect.closeTo(1.413, 3),
        "72": expect.closeTo(1.995, 3),
      });
      expect(engineVolume).toBe(100);

      setPlaybackSettings({ turnUpQuietTracks: false });
      expect(lastBoosts()).toEqual({});
    });

    it("gives the engine each track's boost as soon as it's measured, the next one's ahead of it, so a gapless move starts it turned up", async () => {
      serveLoudness({ "71": "-20", "72": "-17" }, { late: true });
      setPlaybackSettings({ turnUpQuietTracks: true });
      await playAlbumFromTrack(albumTracks.slice(0, 2), albumTracks[0], album);
      lateAnswers.get("71")!();
      await settle();
      expect(lastBoosts()).toEqual({ "71": expect.closeTo(1.995, 3) });

      lateAnswers.get("72")!();
      await settle();

      expect(lastBoosts()).toEqual({
        "71": expect.closeTo(1.995, 3),
        "72": expect.closeTo(1.413, 3),
      });
    });

    it("on iOS, turns the engine's flat equalizer on with Turn Up Quiet Tracks, which puts its audio tap on every item, and leaves it alone on Android", () => {
      equalizer.setEnabled.mockClear();

      setPlaybackSettings({ turnUpQuietTracks: true });

      if (IS_IOS) expect(equalizer.setEnabled).toHaveBeenCalledWith(true);
      else expect(equalizer.setEnabled).not.toHaveBeenCalled();
    });

    it("offline, levels a saved track by the measurement kept with it", async () => {
      mockOffline = true;
      mockSavedFiles.set("71", "/files/71.flac");
      mockSavedLoudness.set("71", -8);

      await playAlbumFromTrack(albumTracks, albumTracks[0], album);

      expect(engineVolume).toBeCloseTo(HALF, 1);
      expect(askedIds()).toEqual([]);
    });
  });

  describe("the listener's own queue", () => {
    const songs = (ids: string[]) =>
      ids.map((id) => track({ id, streamPath: `/stream/12/${id}` }));
    const albumTracks = songs(["71", "72", "73", "74"]);
    const review = { ...clip, id: "review-job-1" };

    // A stateful stand-in for the engine playlist.
    let playlistIds: string[] = [];

    async function settle() {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    /** 71 playing, with 81 and 82 added. */
    beforeEach(async () => {
      queue.createPlaylist.mockImplementation(() => {
        playlistIds = [];
        return Promise.resolve("playlist-1");
      });
      queue.addTracksToPlaylist.mockImplementation((_, tracks, index) => {
        const ids = tracks.map((t) => t.id);
        playlistIds.splice(index ?? playlistIds.length, 0, ...ids);
        return Promise.resolve();
      });
      queue.removeTracksFromPlaylist.mockImplementation((_, ids) => {
        playlistIds = playlistIds.filter((id) => !ids.includes(id));
        return Promise.resolve();
      });
      queue.reorderTrackInPlaylist.mockImplementation((_, id, newIndex) => {
        playlistIds.splice(playlistIds.indexOf(id), 1);
        playlistIds.splice(newIndex, 0, id);
        return Promise.resolve();
      });
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "71" }, "user_action");
      await addToQueue(songs(["81", "82"]), album);
      player.getState.mockResolvedValue(
        playerState({ currentTrack: { ...clip, id: "71" }, currentIndex: 0 }),
      );
    });

    afterEach(async () => {
      mockOffline = false;
      mockSavedFiles.clear();
      await forgetQueue();
    });

    it.each([
      ["", async () => {}],
      [" after a preview clip", () => playItem(clip)],
      [" during a review preview", () => playInPlaceOfQueue(review)],
    ])("plays after the first song of a new album%s", async (_, before) => {
      const newAlbum = songs(["91", "81", "93"]);
      await before();

      await playAlbumFromTrack(newAlbum, newAlbum[0], album);

      // The new album has 81 too, so the one added is a copy.
      expect(playlistIds).toEqual(["91", "81#2", "82", "81", "93"]);
    });

    it("holds only the songs that haven't had their turn", async () => {
      engine.trackChange({ ...clip, id: "81" }, "end");

      await playAlbumFromTrack(songs(["91", "92"]), songs(["91"])[0], album);

      expect(playlistIds).toEqual(["91", "82", "92"]);
    });

    it("keeps its order and plays next when the album shuffles and unshuffles", async () => {
      const added = Array.from({ length: 10 }, (_, i) => String(83 + i));
      await addToQueue(songs(added), album);

      await setShuffle(true);
      expect(playlistIds.slice(0, 13)).toEqual(["71", "81", "82", ...added]);

      // On from a song the album has further down.
      await playQueueItem("73");
      await setShuffle(false);
      expect(playlistIds).toEqual([
        "71",
        "72",
        "73",
        "81",
        "82",
        ...added,
        "74",
      ]);
    });

    it.each([
      ["the queue panel", () => playQueueItem("73")],
      [
        "CarPlay's Up Next, which the engine makes by itself",
        () => engine.trackChange({ ...clip, id: "73" }, "user_action"),
      ],
    ])("still plays next after a jump past it from %s", async (_, jump) => {
      await jump();
      await settle();

      expect(playlistIds).toEqual(["71", "72", "73", "81", "82", "74"]);
      await addToQueue(songs(["83"]), album);
      expect(playlistIds).toEqual(["71", "72", "73", "81", "82", "83", "74"]);
    });

    it("drops the songs before one picked within it", async () => {
      await playQueueItem("82");
      await addToQueue(songs(["83"]), album);

      expect(playlistIds).toEqual(["71", "81", "82", "83", "72", "73", "74"]);
    });

    it("offline, lets go of songs the player passes over", async () => {
      mockOffline = true;
      mockSavedFiles.set("71", "/files/71.flac");
      mockSavedFiles.set("72", "/files/72.flac");

      engine.trackChange({ ...clip, id: "81" }, "end");
      await settle();
      expect(player.playSong).toHaveBeenLastCalledWith("72", "playlist-1");
      engine.trackChange({ ...clip, id: "72" }, "user_action");
      await settle();

      // Brought along, they'd be passed over again after every song.
      expect(playlistIds).toEqual(["71", "81", "82", "72", "73", "74"]);
    });

    it("takes a new song at its end after going back a track", async () => {
      await playQueueItem("72");
      engine.trackChange({ ...clip, id: "71" }, "user_action");

      await addToQueue(songs(["83"]), album);

      expect(playlistIds).toEqual(["71", "72", "81", "82", "83", "73", "74"]);
    });
  });

  describe("when the connection goes mid-queue", () => {
    afterEach(() => {
      mockOffline = false;
      mockSavedFiles.clear();
    });

    it("passes over a track that isn't saved for the next one that is", async () => {
      const albumTracks = ["71", "72", "73"].map((id, index) =>
        track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
      );
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "71" }, "user_action");
      jest.clearAllMocks();

      mockOffline = true;
      mockSavedFiles.set("71", "/files/71.flac");
      mockSavedFiles.set("73", "/files/73.flac");
      engine.trackChange({ ...clip, id: "72" }, "skip");
      // The jump is chained on the play queue.
      await new Promise((resolve) => setImmediate(resolve));

      expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
    });

    it("moves the upcoming tracks saved since the queue began onto their files", async () => {
      const albumTracks = ["71", "72", "73"].map((id, index) =>
        track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
      );
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "71" }, "user_action");
      jest.clearAllMocks();

      mockSavedFiles.set("71", "/files/71.flac");
      mockSavedFiles.set("73", "/files/73.flac");
      mockOffline = true;
      mockNetworkListeners.forEach((listener) => listener(true));
      await new Promise((resolve) => setImmediate(resolve));

      // The playing track stays as the engine holds it.
      expect(player.updateTracks).toHaveBeenCalledTimes(1);
      expect(player.updateTracks).toHaveBeenCalledWith([
        expect.objectContaining({ id: "73", url: "/files/73.flac" }),
      ]);
    });
  });

  describe("when a song's file on the phone is gone", () => {
    const albumTracks = ["71", "72", "73"].map((id, index) =>
      track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
    );
    const fetched = "/caches/prefetch/72.flac";
    const saved = "/files/72.flac";
    const missing = jest.fn();
    let stopMissing = () => {};

    async function settle() {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    const stream72 = expect.objectContaining({
      id: "72",
      url: expect.stringContaining("/api/stream/12/72?"),
    });

    /** iOS never loads what's put in a failed track's place, so the queue is rebuilt. */
    function expectStreamOf72() {
      if (IS_IOS) {
        expect(queue.addTracksToPlaylist).toHaveBeenCalledWith(
          "playlist-1",
          expect.arrayContaining([stream72]),
        );
        expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
      } else {
        expect(player.updateTracks).toHaveBeenCalledWith([stream72]);
      }
    }

    /**
     * 71 plays on into 72, whose file at `url` the engine fails to open, `at`
     * seconds in.
     */
    async function failsToOpen72(url: string, before = () => {}, at = 0) {
      engine.trackChange({ ...clip, id: "72", url }, "end");
      player.getState.mockResolvedValue(
        playerState({
          currentTrack: { ...clip, id: "72", url },
          currentPosition: at,
          currentState: "stopped",
        }),
      );
      before();
      jest.clearAllMocks();
      engine.stateChange("stopped", "error");
      await settle();
    }

    const losses = [
      {
        file: "fetched",
        url: fetched,
        // The cache found it gone, so it no longer names it.
        lose: () => mockLostFiles.add("72"),
      },
      {
        file: "saved",
        url: saved,
        lose: () => {
          mockSavedFiles.set("72", saved);
          mockLostSaves.add("72");
        },
      },
    ];

    beforeEach(async () => {
      stopMissing = onMissingFile(missing);
      await forgetQueue();
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "71" }, "user_action");
      engine.stateChange("playing", undefined);
    });

    afterEach(async () => {
      stopMissing();
      resetFileSystem();
      mockOffline = false;
      mockCachedFiles.clear();
      mockSavedFiles.clear();
      mockLostFiles.clear();
      mockLostSaves.clear();
      await forgetQueue();
    });

    it.each(losses)(
      "plays the song on from its stream when its $file file is gone",
      async ({ url, lose }) => {
        lose();
        await failsToOpen72(url);

        expectStreamOf72();
        expect(player.play).toHaveBeenCalled();
        expect(player.skipToNext).not.toHaveBeenCalled();
        expect(missing).not.toHaveBeenCalled();
      },
    );

    it("picks up at the place a seek asked for when the seek finds the file gone", async () => {
      // The engine fails the seek to 110 before it reports any progress there.
      await failsToOpen72(fetched, () => engine.progress(2, 240, false), 110);

      expect(player.seek).toHaveBeenLastCalledWith(110);
    });

    describe("when a file that's there won't play", () => {
      beforeEach(() => {
        mockCachedFiles.set("72", fetched);
        writeFakeFile(`file://${fetched}`, 1);
      });

      it("drops a fetched one and plays the song on from its stream", async () => {
        await failsToOpen72(fetched);

        expectStreamOf72();
        expect(player.play).toHaveBeenCalled();
        expect(mockCachedFiles.has("72")).toBe(false);
      });

      it("has the stream ready before its turn when a fetched one fails in the queue", async () => {
        jest.clearAllMocks();
        engineNeedsUrls([{ ...clip, id: "72", url: fetched }], 5);
        await settle();

        expect(player.updateTracks.mock.calls).toEqual([[[stream72]]]);
        expect(mockCachedFiles.has("72")).toBe(false);
      });

      it("keeps the file of a song that only stalls", async () => {
        engine.trackChange({ ...clip, id: "72", url: fetched }, "end");
        engineNeedsUrls([{ ...clip, id: "72", url: fetched }], 5);
        await settle();

        expect(mockCachedFiles.has("72")).toBe(true);
      });

      it("plays the stream when its turn came before the stream did", async () => {
        engineNeedsUrls([{ ...clip, id: "72", url: fetched }], 5);
        await settle();
        const stream = player.updateTracks.mock.lastCall![0][0].url;
        await failsToOpen72(stream);

        expectStreamOf72();
        expect(player.play).toHaveBeenCalled();

        // The stream's own failures are another matter.
        await failsToOpen72(stream);
        expect(player.play).not.toHaveBeenCalled();
      });

      it("leaves the song tapped as it failed to play", async () => {
        await failsToOpen72(fetched, () => {
          void playQueueItem("73");
        });

        expect(player.playSong).toHaveBeenLastCalledWith("73", "playlist-1");
        expect(queue.loadPlaylist).not.toHaveBeenCalled();
      });

      it("offline, drops it and plays the next song on the phone", async () => {
        mockOffline = true;
        mockSavedFiles.set("73", "/files/73.flac");
        await failsToOpen72(fetched);

        expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
        expect(missing).toHaveBeenCalledWith({
          track: expect.objectContaining({ id: "72" }),
          paused: false,
        });
      });

      it("has the engine leave a fetched one to the app, but not a saved one", async () => {
        mockSavedFiles.set("73", "/files/73.flac");
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);

        const added = queue.addTracksToPlaylist.mock.lastCall![1];
        const leftToApp = added
          .filter((item) => item.extraPayload?.pocketFailsToApp === true)
          .map((item) => item.id);
        expect(leftToApp).toEqual(["72"]);
      });
    });

    it("tells of a stream that fails, but not of a song that only needs a source", async () => {
      const failed = jest.fn();
      const stop = onSourceFailed(failed);
      engineNeedsUrls([{ ...clip, id: "72", url: "" }], 5);
      expect(failed).not.toHaveBeenCalled();

      engineNeedsUrls([{ ...clip, id: "72", url: "https://a/72" }], 5);
      expect(failed).toHaveBeenCalledWith(
        expect.objectContaining({ id: "72", streamPath: "/stream/12/72" }),
      );
      await settle();
      stop();
    });

    it("leaves a saved file that's still there as it was", async () => {
      mockSavedFiles.set("72", saved);
      writeFakeFile(`file://${saved}`, 1);
      await failsToOpen72(saved);

      expect(player.updateTracks).not.toHaveBeenCalled();
      expect(player.playSong).not.toHaveBeenCalled();
      expect(player.play).not.toHaveBeenCalled();
    });

    it("passes over a song once when the engine reports its failure twice", async () => {
      losses[1].lose();
      await failsToOpen72(saved, () => {
        mockOffline = true;
        mockSavedFiles.set("73", "/files/73.flac");
        engine.stateChange("stopped", "error");
      });

      expect(player.playSong).toHaveBeenCalledTimes(1);
      expect(missing).toHaveBeenCalledTimes(1);
    });

    it("moves on, saying why, from a file that's gone when nothing names another source yet", async () => {
      // As for a saved file being saved again.
      mockSavedFiles.set("72", saved);
      await failsToOpen72(saved);

      expect(player.updateTracks).not.toHaveBeenCalled();
      expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
      expect(missing).toHaveBeenCalledWith({
        track: expect.objectContaining({ id: "72" }),
        paused: false,
      });
    });

    it.each(losses)(
      "offline, passes over a song whose $file file is gone for the next one on the phone, and says why",
      async ({ url, lose }) => {
        lose();
        await failsToOpen72(url, () => {
          mockOffline = true;
          mockSavedFiles.set("73", "/files/73.flac");
        });

        expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
        expect(missing).toHaveBeenCalledWith({
          track: expect.objectContaining({ id: "72" }),
          paused: false,
        });
      },
    );

    it("offline and paused, passes over a song whose file is gone without playing", async () => {
      mockLostFiles.add("72");
      await failsToOpen72(fetched, () => {
        engine.stateChange("paused", undefined);
        mockOffline = true;
        mockSavedFiles.set("73", "/files/73.flac");
      });

      expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
      expect(player.play).not.toHaveBeenCalled();
    });

    it("offline, pauses on a song whose file is gone when nothing after it is on the phone", async () => {
      losses[1].lose();
      await failsToOpen72(saved, () => {
        mockOffline = true;
      });

      expect(player.pause).toHaveBeenCalled();
      expect(player.playSong).not.toHaveBeenCalled();
      expect(missing).toHaveBeenCalledWith({
        track: expect.objectContaining({ id: "72" }),
        paused: true,
      });
    });
  });

  describe("when a song is deleted from the Library", () => {
    const albumTracks = ["71", "72", "73"].map((id, index) =>
      track({
        id,
        trackNumber: index + 1,
        streamPath: `/library/stream/12/${id}`,
      }),
    );

    beforeEach(() =>
      // Autoplay would queue more after the last song.
      setPlaybackSettings({ ...DEFAULT_PLAYBACK_SETTINGS, autoplay: false }),
    );
    afterEach(() => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));

    async function playFrom(
      tracks: Track[],
      index: number,
      state: "playing" | "paused",
    ) {
      await forgetQueue();
      await playAlbumFromTrack(tracks, tracks[index], album);
      engine.trackChange({ ...clip, id: tracks[index].id }, "user_action");
      engine.stateChange(state, undefined);
      jest.clearAllMocks();
    }

    async function renderQueue() {
      const { result, unmount } = await renderHook(() => useQueue());
      return {
        ids: () => result.current.items.map((item) => item.id),
        currentId: () => result.current.currentId,
        unmount,
      };
    }

    it("names the new next song, going around only on repeat all", async () => {
      await setRepeatMode("off");
      await playFrom(albumTracks, 1, "playing");
      const { result, unmount } = await renderHook(() => useNextTrack());
      expect(result.current?.id).toBe("73");

      await act(() => removeLibraryTrackFromQueue("73"));
      expect(result.current).toBeNull();

      await act(() => setRepeatMode("all"));
      expect(result.current?.id).toBe("71");
      await act(() => setRepeatMode("off"));
      await unmount();
    });

    it("takes a queued song out and leaves playback alone", async () => {
      await playFrom(albumTracks, 0, "playing");
      const queued = await renderQueue();

      await act(() => removeLibraryTrackFromQueue("73"));

      expect(queue.removeTracksFromPlaylist).toHaveBeenCalledWith(
        "playlist-1",
        ["73"],
      );
      expect(player.playSong).not.toHaveBeenCalled();
      expect(player.pause).not.toHaveBeenCalled();
      expect(queued.ids()).toEqual(["71", "72"]);
      await queued.unmount();
    });

    it("moves on from the playing song before taking it out", async () => {
      await playFrom(albumTracks, 1, "playing");
      const queued = await renderQueue();

      await act(() => removeLibraryTrackFromQueue("72"));

      expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
      expect(player.play).toHaveBeenCalledTimes(1);
      // The engine is off the song before it's removed.
      expect(player.playSong.mock.invocationCallOrder[0]).toBeLessThan(
        queue.removeTracksFromPlaylist.mock.invocationCallOrder[0],
      );
      expect(queued.ids()).toEqual(["71", "73"]);
      expect(queued.currentId()).toBe("73");
      await queued.unmount();
    });

    it("keeps a paused player paused on the next song", async () => {
      await playFrom(albumTracks, 1, "paused");

      await act(() => removeLibraryTrackFromQueue("72"));

      expect(player.playSong).toHaveBeenCalledWith("73", "playlist-1");
      expect(player.play).not.toHaveBeenCalled();
    });

    it("stops on the song before when the last one goes", async () => {
      await playFrom(albumTracks, 2, "playing");
      const queued = await renderQueue();

      await act(() => removeLibraryTrackFromQueue("73"));

      expect(player.pause).toHaveBeenCalled();
      expect(player.playSong).toHaveBeenCalledWith("72", "playlist-1");
      expect(player.play).not.toHaveBeenCalled();
      expect(queued.ids()).toEqual(["71", "72"]);
      expect(queued.currentId()).toBe("72");
      await queued.unmount();
    });

    it("goes round to the top on repeat all", async () => {
      await playFrom(albumTracks, 2, "playing");
      await setRepeatMode("all");

      try {
        await act(() => removeLibraryTrackFromQueue("73"));

        expect(player.playSong).toHaveBeenCalledWith("71", "playlist-1");
        expect(player.play).toHaveBeenCalledTimes(1);
      } finally {
        await setRepeatMode("off");
      }
    });

    it("keeps the song out of the queue even when the engine refuses to drop it", async () => {
      await playFrom(albumTracks, 0, "playing");
      const queued = await renderQueue();
      queue.removeTracksFromPlaylist.mockRejectedValueOnce(new Error("busy"));

      await act(() =>
        expect(removeLibraryTrackFromQueue("73")).rejects.toThrow("busy"),
      );

      expect(queued.ids()).toEqual(["71", "72"]);
      await queued.unmount();
    });

    it("clears the queue when the song was all it held", async () => {
      await playFrom([albumTracks[0]], 0, "playing");
      const queued = await renderQueue();

      await act(() => removeLibraryTrackFromQueue("71"));

      expect(player.pause).toHaveBeenCalled();
      expect(queue.deletePlaylist).toHaveBeenCalledWith("playlist-1");
      expect(queued.ids()).toEqual([]);
      expect(queued.currentId()).toBeNull();
      await queued.unmount();
    });
  });

  describe("while a hold keeps playback paused", () => {
    async function playing() {
      await forgetQueue();
      await playAlbumFromTrack([track()], track(), album);
      engine.trackChange({ ...clip, id: "77" }, "user_action");
      engine.stateChange("playing", undefined);
      jest.clearAllMocks();
    }

    async function holdThenRelease() {
      const hold = holdPlayback();
      await hold.paused;
      engine.stateChange("paused", undefined);
      hold.release();
    }

    it("pauses again a play the engine reports, until released", async () => {
      await playing();
      const hold = holdPlayback();
      await hold.paused;
      engine.stateChange("paused", undefined);
      expect(player.pause).toHaveBeenCalledTimes(1);

      // Play pressed on the lock screen.
      engine.stateChange("playing", undefined);
      expect(player.pause).toHaveBeenCalledTimes(2);

      hold.release();
      engine.stateChange("playing", undefined);
      expect(player.pause).toHaveBeenCalledTimes(2);
    });

    it("plays on from where the hold paused it", async () => {
      await playing();
      await holdThenRelease();

      await resumeAfterHold();

      expect(player.play).toHaveBeenCalledTimes(1);
    });

    it("leaves alone a track that was paused when the hold began", async () => {
      await playing();
      engine.stateChange("paused", undefined);
      await holdThenRelease();

      await resumeAfterHold();

      expect(player.pause).not.toHaveBeenCalled();
      expect(player.play).not.toHaveBeenCalled();
    });

    it.each([
      [
        "a new queue started",
        () =>
          playAlbumFromTrack([track({ id: "78" })], track({ id: "78" }), album),
      ],
      [
        "the track played and paused again",
        () => {
          engine.stateChange("playing", undefined);
          engine.stateChange("paused", undefined);
        },
      ],
    ])("does not play on once %s after the hold", async (_, playedSince) => {
      await playing();
      await holdThenRelease();
      await playedSince();
      jest.clearAllMocks();

      await resumeAfterHold();

      expect(player.play).not.toHaveBeenCalled();
    });
  });

  describe("a conversion the playing track streams", () => {
    const fiveTracks = ["78", "79", "80", "81", "82"].map((id, index) =>
      track({
        id,
        trackNumber: index + 1,
        identityKey: `recording:${id}`,
        streamPath: `/library/stream/12/${id}`,
        bitrateKbps: 900,
      }),
    );
    const albumTracks = fiveTracks.slice(0, 3);
    /** Aurral's AAC conversion, which it streams as it makes it. */
    const stream = (id: string) =>
      `https://test.example/api/library/stream/12/${id}?format=aac&maxBitRate=192&token=test-token-123`;
    /** The FLAC original, which ignores the profile. */
    const original = (id: string) =>
      `https://test.example/api/library/stream/12/${id}?token=test-token-123`;

    beforeEach(() => {
      jest.useFakeTimers();
      // Earlier tests leave the engine reporting tracks of their own.
      player.getState.mockResolvedValue(playerState({ currentTrack: null }));
      mockCheckConversion.mockResolvedValue(false);
      setPlaybackSettings({
        transcoding: {
          ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
          wifi: { format: "aac", kbps: 192, losslessOnly: false },
        },
      });
    });

    afterEach(async () => {
      // A wait still going would hold its track's ask into the next test,
      // as the fake clock it sleeps on goes with the test.
      await forgetQueue();
      await jest.advanceTimersByTimeAsync(60_000);
      mockCheckConversion.mockReset();
      setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
      jest.useRealTimers();
    });

    /** The engine moves onto `id`, which has no source yet, and asks for one. */
    function engineMovesTo(id: string) {
      engine.trackChange({ ...clip, id, url: "" }, "skip");
      engineNeedsUrls([{ ...clip, id, url: "" }], 0);
    }

    /** The engine gives up on the stream of `id`, the track it's on. */
    function streamFails(id: string) {
      player.getState.mockResolvedValue(
        playerState({
          currentTrack: { ...clip, id, url: stream(id) },
          currentState: "stopped",
        }),
      );
      engine.stateChange("buffering", undefined);
      engine.stateChange("stopped", "error");
    }

    it("starts a queue on its first track's conversion stream, the rest waiting", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);

      expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
        expect.objectContaining({
          id: "78",
          url: stream("78"),
          extraPayload: expect.objectContaining({
            pocketSeeksByTimeOffset: true,
          }),
        }),
        expect.objectContaining({
          id: "79",
          url: "",
          extraPayload: expect.objectContaining({ pocketDeferredUrl: true }),
        }),
        expect.objectContaining({ id: "80", url: "" }),
      ]);
      expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 0);
      expect(player.play).toHaveBeenCalledTimes(1);
    });

    it("hands a track the engine moves onto its conversion stream, never the original", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);

      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);

      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: "79",
          url: stream("79"),
          extraPayload: expect.objectContaining({
            pocketSeeksByTimeOffset: true,
          }),
        }),
      ]);
      expect(player.updateTracks).not.toHaveBeenCalledWith([
        expect.objectContaining({ url: original("79") }),
      ]);
    });

    it("hands the engine no stream while the session is checked", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      mockSessionRefused = true;
      try {
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(5_000);
        expect(player.updateTracks).not.toHaveBeenCalledWith([
          expect.objectContaining({ id: "79", url: stream("79") }),
        ]);
      } finally {
        mockSessionRefused = false;
      }
      await jest.advanceTimersByTimeAsync(1_000);

      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "79", url: stream("79") }),
      ]);
    });

    it("shows the format a stream or fetched file converts to, not the original's", async () => {
      const fetched = "/caches/79_transcoded_aac-192.aac";
      mockCachedFiles.set("79", fetched);
      mockCachedTranscodes.set(fetched, { format: "aac", kbps: 192 });
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        await act(() => playAlbumFromTrack(albumTracks, albumTracks[0], album));
        expect(result.current).toEqual(
          expect.objectContaining({
            id: "78",
            audioFormat: "AAC",
            bitrateKbps: 192,
          }),
        );
        expect(result.current?.converting).toBeUndefined();

        await act(async () => {
          engineMovesTo("79");
          await jest.advanceTimersByTimeAsync(0);
        });
        expect(player.updateTracks).toHaveBeenLastCalledWith([
          expect.objectContaining({ id: "79", url: fetched }),
        ]);
        expect(result.current).toEqual(
          expect.objectContaining({
            id: "79",
            audioFormat: "AAC",
            bitrateKbps: 192,
          }),
        );
      } finally {
        mockCachedFiles.clear();
        mockCachedTranscodes.clear();
        await unmount();
      }
    });

    it("tells progress the format a stream converts to", async () => {
      const heard = jest.fn();
      const stop = onProgress(heard);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        engine.progress(5, 240, false);
      } finally {
        stop();
      }

      const { track: heardTrack } = heard.mock.calls.at(-1)![0];
      expect(heardTrack).toEqual(
        expect.objectContaining({ id: "79", audioFormat: "AAC" }),
      );
    });

    it("keeps the playing track's stream when its cover arrives", async () => {
      const cover = "https://img.example/kid-a.jpg";
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        // A playlist's tracks come without covers, which the app looks up.
        await act(() =>
          playAlbumFromTrack(albumTracks, albumTracks[0], {
            ...album,
            artworkUrl: null,
          }),
        );
        await act(async () => {
          engineMovesTo("79");
          await jest.advanceTimersByTimeAsync(0);
        });

        await act(() =>
          setQueuedAlbumCovers(new Map([[album.albumMbid, cover]])),
        );

        // The engine refuses a new URL for the track it plays, and the
        // cover with it.
        expect(player.updateTracks).toHaveBeenLastCalledWith(
          expect.arrayContaining([
            expect.objectContaining({
              id: "79",
              url: stream("79"),
              artwork: cover,
            }),
          ]),
        );
        expect(result.current).toEqual(
          expect.objectContaining({
            id: "79",
            artwork: cover,
            audioFormat: "AAC",
            bitrateKbps: 192,
          }),
        );
      } finally {
        await unmount();
      }
    });

    it("leaves a track the engine moved off waiting for its source again", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);

      engine.trackChange({ ...clip, id: "80", url: "" }, "skip");
      await jest.advanceTimersByTimeAsync(0);

      // Its stream would load early beside the fetch ahead of it.
      expect(player.updateTracks).toHaveBeenCalledWith([
        expect.objectContaining({
          id: "79",
          url: "",
          extraPayload: expect.objectContaining({ pocketDeferredUrl: true }),
        }),
      ]);
    });

    it("picks a stream the engine gave up on up where it stopped, once Aurral converts it again", async () => {
      mockCheckConversion
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);
      engine.progress(42, 240, false);
      player.play.mockClear();

      streamFails("79");
      await jest.advanceTimersByTimeAsync(1_000);

      expect(mockCheckConversion).toHaveBeenCalledWith(
        "/library/stream/12/79",
        { format: "aac", kbps: 192 },
      );
      expect(player.seek).toHaveBeenCalledWith(42);
      expect(player.play).toHaveBeenCalledTimes(1);
      expect(player.skipToNext).not.toHaveBeenCalled();
    });

    it("doesn't start a stream again that was paused while it waited", async () => {
      mockCheckConversion
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "78", url: stream("78") }, "skip");
      player.play.mockClear();

      streamFails("78");
      engine.stateChange("paused", undefined);
      await jest.advanceTimersByTimeAsync(1_000);

      expect(player.seek).toHaveBeenCalled();
      expect(player.play).not.toHaveBeenCalled();
    });

    it("stops checking once the stream plays again", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "78", url: stream("78") }, "skip");
      streamFails("78");
      await jest.advanceTimersByTimeAsync(0);
      // A play restarts it in the engine.
      engine.stateChange("playing", undefined);
      await jest.advanceTimersByTimeAsync(31_000);

      expect(mockCheckConversion).toHaveBeenCalledTimes(1);
      expect(player.seek).not.toHaveBeenCalled();
      expect(player.skipToNext).not.toHaveBeenCalled();
    });

    it("moves on from a stream that fails again each time it restarts", async () => {
      mockCheckConversion.mockResolvedValue(true);
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        for (let restart = 0; restart < 6; restart++) {
          streamFails("79");
          await jest.advanceTimersByTimeAsync(31_000);
          // Too short a play to count as playing on.
          engine.stateChange("playing", undefined);
          engine.progress(3, 240, false);
        }
        expect(player.seek).toHaveBeenCalledTimes(6);
        expect(player.skipToNext).not.toHaveBeenCalled();

        streamFails("79");
        await jest.advanceTimersByTimeAsync(0);
      } finally {
        stop();
      }

      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      expect(failed).toHaveBeenCalledWith({
        track: expect.objectContaining({ id: "79" }),
        paused: false,
      });
    });

    it("plays on past a stream that failed from beyond the audio's end", async () => {
      mockCheckConversion.mockResolvedValue(true);
      mockConversionEndsBefore.mockResolvedValueOnce(true);
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        engine.progress(230, 240, true);
        player.seek.mockClear();

        streamFails("79");
        await jest.advanceTimersByTimeAsync(0);
      } finally {
        stop();
      }

      expect(mockConversionEndsBefore).toHaveBeenCalledWith(
        expect.any(String),
        expect.anything(),
        230,
      );
      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      expect(player.seek).not.toHaveBeenCalled();
      expect(failed).not.toHaveBeenCalled();
    });

    it("restarts a failed stream where the audio still goes on", async () => {
      mockCheckConversion.mockResolvedValue(true);
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);
      engine.progress(120, 240, true);
      player.seek.mockClear();

      streamFails("79");
      await jest.advanceTimersByTimeAsync(0);

      expect(player.seek).toHaveBeenCalledWith(120);
      expect(player.skipToNext).not.toHaveBeenCalled();
    });

    it("picks up a stream again that fails as it restarts", async () => {
      mockCheckConversion.mockResolvedValue(true);
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);
      player.seek.mockClear();
      // Aurral turns the stream down again at once.
      player.seek.mockImplementationOnce(async () => streamFails("79"));

      streamFails("79");
      await jest.advanceTimersByTimeAsync(0);
      expect(player.seek).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1_000);

      expect(player.seek).toHaveBeenCalledTimes(2);
    });

    it("hands a track its stream again when the engine comes back to it while it waits", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);
      streamFails("79");
      await jest.advanceTimersByTimeAsync(0);
      engine.trackChange({ ...clip, id: "80", url: "" }, "skip");
      await jest.advanceTimersByTimeAsync(0);
      player.updateTracks.mockClear();

      engineMovesTo("79");
      await jest.advanceTimersByTimeAsync(0);

      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "79", url: stream("79") }),
      ]);
    });

    it("moves on from a song whose conversion keeps failing, and says why", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        streamFails("79");

        // Six tries, the wait doubling from a second.
        await jest.advanceTimersByTimeAsync(1_000 + 2_000 + 4_000 + 8_000);
        expect(player.skipToNext).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(16_000);
      } finally {
        stop();
      }

      expect(mockCheckConversion).toHaveBeenCalledTimes(6);
      // The engine's own skip, which keeps a paused player paused.
      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      expect(failed).toHaveBeenCalledWith({
        track: expect.objectContaining({ id: "79" }),
        paused: false,
      });
      expect(player.updateTracks).not.toHaveBeenCalledWith([
        expect.objectContaining({ url: original("79") }),
      ]);
    });

    it("pauses after one pass of a queue it can't convert at all", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await setRepeatMode("all");
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        for (const id of ["78", "79", "80"]) {
          engineMovesTo(id);
          await jest.advanceTimersByTimeAsync(0);
          streamFails(id);
          await jest.advanceTimersByTimeAsync(31_000);
        }
      } finally {
        stop();
        await setRepeatMode("off");
      }

      expect(failed).toHaveBeenCalledTimes(3);
      expect(player.skipToNext).toHaveBeenCalledTimes(2);
      expect(player.skipToIndex).not.toHaveBeenCalled();
      expect(player.pause).toHaveBeenCalled();
    });

    it("pauses after three songs in a row can't be converted", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(fiveTracks, fiveTracks[0], album);
        for (const id of ["78", "79", "80"]) {
          engineMovesTo(id);
          await jest.advanceTimersByTimeAsync(0);
          // Each plays a moment of what arrived before it fails.
          engine.stateChange("playing", undefined);
          engine.progress(3, 240, false);
          streamFails(id);
          await jest.advanceTimersByTimeAsync(31_000);
        }
      } finally {
        stop();
      }

      expect(player.skipToNext).toHaveBeenCalledTimes(2);
      expect(failed).toHaveBeenLastCalledWith({
        track: expect.objectContaining({ id: "80" }),
        paused: true,
      });
      expect(player.pause).toHaveBeenCalled();
    });

    it("starts the run of failed songs over once a song plays on", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(fiveTracks, fiveTracks[0], album);
        for (const id of ["78", "79", "80"]) {
          engineMovesTo(id);
          await jest.advanceTimersByTimeAsync(0);
          if (id === "79") {
            engine.stateChange("playing", undefined);
            engine.progress(5, 240, false);
            engine.progress(11, 240, false);
          }
          streamFails(id);
          await jest.advanceTimersByTimeAsync(31_000);
        }
      } finally {
        stop();
      }

      expect(player.skipToNext).toHaveBeenCalledTimes(3);
      expect(player.pause).not.toHaveBeenCalled();
    });

    it("starts the run of failed songs over when the engine moves off a song that plays", async () => {
      await playAlbumFromTrack(fiveTracks, fiveTracks[0], album);
      for (const id of ["78", "79", "80", "81"]) {
        engineMovesTo(id);
        await jest.advanceTimersByTimeAsync(0);
        if (id === "79") {
          // Skipped a moment in.
          engine.stateChange("playing", undefined);
          engine.progress(5, 240, false);
          continue;
        }
        streamFails(id);
        await jest.advanceTimersByTimeAsync(31_000);
      }

      expect(player.skipToNext).toHaveBeenCalledTimes(3);
      expect(player.pause).not.toHaveBeenCalled();
    });

    it("goes around a repeating queue without starting a paused player", async () => {
      try {
        await setRepeatMode("all");
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("80");
        await jest.advanceTimersByTimeAsync(0);
        streamFails("80");
        await jest.advanceTimersByTimeAsync(31_000);
      } finally {
        await setRepeatMode("off");
      }

      expect(player.skipToIndex).toHaveBeenCalledWith(0);
      expect(player.playSong).not.toHaveBeenCalled();
      // That skip asks for no source, so the facade does, and takes the
      // stream back from the track it left.
      expect(player.updateTracks).toHaveBeenCalledWith([
        expect.objectContaining({ id: "78", url: stream("78") }),
      ]);
      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "80", url: "" }),
      ]);
    });

    it("stays where a tap moved the engine as the last try fails", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        streamFails("79");
        await jest.advanceTimersByTimeAsync(0);
        // The tap's event hasn't reached the facade yet.
        player.getState.mockResolvedValue(
          playerState({ currentTrack: { ...clip, id: "82" } }),
        );
        await jest.advanceTimersByTimeAsync(31_000);
      } finally {
        stop();
      }

      expect(failed).not.toHaveBeenCalled();
      expect(player.skipToNext).not.toHaveBeenCalled();
    });

    it("plays the nearest saved track when the connection goes while it waits", async () => {
      mockSavedFiles.set("80", "/saved/80.flac");
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        streamFails("79");
        await jest.advanceTimersByTimeAsync(0);
        mockOffline = true;
        await jest.advanceTimersByTimeAsync(1_000);
      } finally {
        mockOffline = false;
        mockSavedFiles.delete("80");
      }

      expect(player.playSong).toHaveBeenCalledWith("80", "playlist-1");
    });

    it("keeps a seek made while the track waits for its source", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], album);
      engine.trackChange({ ...clip, id: "79", url: "" }, "skip");
      await jest.advanceTimersByTimeAsync(0);

      // Before the engine's ask for the source is answered.
      await seekTo(100);
      engineNeedsUrls([{ ...clip, id: "79", url: "" }], 0);
      await jest.advanceTimersByTimeAsync(0);
      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "79", url: stream("79") }),
      ]);
      player.seek.mockClear();
      // The engine dropped the seek, so the stream starts from the top.
      engine.progress(0, 240, false);

      expect(player.seek).toHaveBeenCalledWith(100);
    });

    it("never hands the engine the original while offline", async () => {
      await playAlbumFromTrack(albumTracks, albumTracks[0], {
        ...album,
        artworkUrl: null,
      });
      try {
        mockOffline = true;
        await setQueuedAlbumCovers(
          new Map([[album.albumMbid, "https://img.example/kid-a.jpg"]]),
        );
      } finally {
        mockOffline = false;
      }

      expect(player.updateTracks).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: "79", url: "" }),
          expect.objectContaining({ id: "80", url: "" }),
        ]),
      );
    });

    it("leaves a paused rebuilt track where it is until a tap on play", async () => {
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      try {
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        engine.stateChange("paused", undefined);
        setAuthToken("new-token");
        await refreshQueueUrls();
        player.getState.mockResolvedValue(
          playerState({
            currentTrack: { ...clip, id: "79", url: stream("79") },
            currentState: "stopped",
          }),
        );
        engine.stateChange("stopped", "error");

        await jest.advanceTimersByTimeAsync(120_000);
        expect(failed).not.toHaveBeenCalled();
        expect(player.skipToNext).not.toHaveBeenCalled();
        // Six tries while held, then none until the tap.
        expect(mockCheckConversion).toHaveBeenCalledTimes(6);
        await jest.advanceTimersByTimeAsync(120_000);
        expect(mockCheckConversion).toHaveBeenCalledTimes(6);

        await resume();
        await jest.advanceTimersByTimeAsync(32_000 + 31_000);
      } finally {
        stop();
      }

      expect(failed).toHaveBeenCalledTimes(1);
      expect(player.skipToNext).toHaveBeenCalledTimes(1);
    });

    it("pauses at the end of the queue when its last song can't be converted", async () => {
      setPlaybackSettings({ autoplay: false });
      const failed = jest.fn();
      const stop = onConversionFailed(failed);
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        await act(() => playAlbumFromTrack(albumTracks, albumTracks[0], album));
        await act(async () => {
          engineMovesTo("80");
          await jest.advanceTimersByTimeAsync(0);
          streamFails("80");
          await jest.advanceTimersByTimeAsync(0);
        });
        // Waiting on Aurral, as for a conversion that hasn't started.
        expect(result.current).toEqual(
          expect.objectContaining({ id: "80", converting: true }),
        );
        await act(async () => {
          await jest.advanceTimersByTimeAsync(31_000);
        });

        expect(failed).toHaveBeenCalledWith({
          track: expect.objectContaining({ id: "80" }),
          paused: true,
        });
        expect(player.pause).toHaveBeenCalled();
        expect(player.skipToNext).not.toHaveBeenCalled();
        expect(player.playSong).not.toHaveBeenCalled();
        // It says so, rather than look as if it were still converting.
        expect(result.current).toEqual(
          expect.objectContaining({ id: "80", conversionFailed: true }),
        );
        expect(result.current?.converting).toBeUndefined();

        // A tap on play restarts the stream in the engine.
        player.play.mockClear();
        await act(async () => {
          await resume();
          await jest.advanceTimersByTimeAsync(0);
        });
        expect(player.play).toHaveBeenCalledTimes(1);
        expect(result.current).toEqual(
          expect.objectContaining({ id: "80", audioFormat: "AAC" }),
        );
        expect(result.current?.conversionFailed).toBeUndefined();
      } finally {
        stop();
        await unmount();
      }
    });

    it.each([
      [
        "a lost connection",
        (cut: boolean) => {
          mockOffline = cut;
        },
      ],
      [
        "a refused session",
        (cut: boolean) => {
          mockSessionRefused = cut;
        },
      ],
    ])(
      "waits out %s without counting it as a failed conversion",
      async (_, setCut) => {
        let cut = false;
        mockCheckConversion.mockImplementation(async () => !cut);
        const failed = jest.fn();
        const stop = onConversionFailed(failed);
        await playAlbumFromTrack(albumTracks, albumTracks[0], album);
        engineMovesTo("79");
        await jest.advanceTimersByTimeAsync(0);
        try {
          streamFails("79");
          cut = true;
          setCut(true);
          // Longer than every try's wait together.
          await jest.advanceTimersByTimeAsync(60_000);
          cut = false;
          setCut(false);
          await jest.advanceTimersByTimeAsync(1_000);
        } finally {
          setCut(false);
          stop();
        }

        expect(failed).not.toHaveBeenCalled();
        expect(player.playSong).not.toHaveBeenCalled();
        expect(player.seek).toHaveBeenCalled();
        expect(player.updateTracks).not.toHaveBeenCalledWith([
          expect.objectContaining({ url: original("79") }),
        ]);
      },
    );
  });

  describe("songs the Library doesn't have", () => {
    let previews: PlayerTrack[] = [];
    let playlists = 0;
    const fullUrl = (id: string) =>
      expect.stringMatching(
        new RegExp(
          `^https://test\\.example/api/previews\\?.*trackName=Song(\\+|%20)${id}&.*durationMs=240000`,
        ),
      );
    const clipUrl = (id: string) =>
      `https://test.example/clips/${id}?token=test-token-123`;

    beforeEach(async () => {
      jest.useFakeTimers();
      setBaseUrl("https://test.example");
      setAuthToken("test-token-123");
      forgetPreviewSources();
      previews = ["1", "2", "3", "4"].map((id) =>
        previewPlayerTrack({
          id,
          title: `Song ${id}`,
          artist: "Radiohead",
          album: "Kid A",
          artwork: null,
          durationMs: 240_000,
          clipPath: `/clips/${id}`,
        })!,
      );
      player.getState.mockResolvedValue(playerState({ currentTrack: null }));
      mockPrepareFullPreview.mockReset().mockResolvedValue(true);
      mockClipExists.mockReset().mockResolvedValue(true);
      await forgetQueue();
      jest.clearAllMocks();
      // The engine names each playlist anew.
      queue.createPlaylist.mockImplementation(
        async () => `preview-playlist-${++playlists}`,
      );
    });

    afterEach(async () => {
      await forgetQueue();
      await jest.advanceTimersByTimeAsync(60_000);
      jest.useRealTimers();
    });

    /** Plays the list from `id`, and has the engine load it and ask. */
    async function playFrom(id: string) {
      await playQueueFrom(previews, id, album);
      await engineMovesTo(id);
    }

    /** The engine moves onto `id`, which has no source yet, and asks for one. */
    async function engineMovesTo(id: string) {
      engine.trackChange({ ...clip, id, url: "" }, "skip");
      // It takes a track with no source for a stop.
      engine.stateChange("stopped", undefined);
      engineNeedsUrls([{ ...clip, id, url: "" }], 0);
      await jest.advanceTimersByTimeAsync(0);
    }

    /** The engine gives up on the stream it has. */
    async function streamFails(at = 0) {
      engine.stateChange("buffering", undefined);
      if (at > 0) {
        engine.stateChange("playing", undefined);
        engine.progress(at, 240, false);
      }
      engine.stateChange("stopped", "error");
      await jest.advanceTimersByTimeAsync(0);
    }

    function missing() {
      const listener = jest.fn();
      return { listener, stop: onPreviewMissing(listener) };
    }

    it("plays the whole song, and asks Aurral only about the one it's on", async () => {
      const loading = jest.fn();
      const stop = onPreviewLoading(loading);
      await playFrom("2");
      stop();

      const [, queued] = queue.addTracksToPlaylist.mock.calls[0];
      expect(queued.map(({ id, url }) => [id, url])).toEqual([
        ["1", ""],
        ["2", ""],
        ["3", ""],
        ["4", ""],
      ]);
      expect(mockPrepareFullPreview).toHaveBeenCalledTimes(1);
      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: "2",
          url: fullUrl("2"),
          duration: 240,
          extraPayload: expect.objectContaining({
            pocketFailsToApp: true,
            pocketHasFragmentIndex: true,
          }),
        }),
      ]);
      expect(loading).toHaveBeenLastCalledWith("2");
    });

    it("reads as loading while Aurral looks a song up", async () => {
      let answer: (found: boolean) => void = () => {};
      mockPrepareFullPreview.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result, unmount } = await renderHook(() => usePlaybackState());
      try {
        await act(() => playFrom("1"));
        expect(result.current).toBe("buffering");

        await act(async () => {
          answer(true);
          await jest.advanceTimersByTimeAsync(0);
          engine.stateChange("playing", undefined);
        });
        expect(result.current).toBe("playing");
      } finally {
        await unmount();
      }
    });

    it("plays the clip of a song Aurral finds no whole copy of", async () => {
      mockPrepareFullPreview.mockResolvedValue(false);
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        await act(() => playFrom("1"));

        // The song's own length would be wrong for its clip.
        expect(player.updateTracks).toHaveBeenLastCalledWith([
          expect.objectContaining({
            id: "1",
            url: clipUrl("1"),
            duration: 0,
            extraPayload: expect.not.objectContaining({
              pocketHasFragmentIndex: true,
            }),
          }),
        ]);
        expect(result.current).toMatchObject({ id: "1", isClip: true });
      } finally {
        await unmount();
      }
    });

    it("moves on from a song with neither, and says so", async () => {
      mockPrepareFullPreview.mockResolvedValue(false);
      mockClipExists.mockResolvedValue(false);
      const { listener, stop } = missing();

      await playFrom("1");
      stop();

      expect(listener).toHaveBeenCalledWith({
        track: expect.objectContaining({ id: "1" }),
        paused: false,
      });
      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      expect(player.pause).not.toHaveBeenCalled();
    });

    it("pauses at the third song in a row with neither", async () => {
      mockPrepareFullPreview.mockResolvedValue(false);
      mockClipExists.mockResolvedValue(false);
      const { listener, stop } = missing();

      await playFrom("1");
      await engineMovesTo("2");
      await engineMovesTo("3");
      stop();

      expect(player.skipToNext).toHaveBeenCalledTimes(2);
      expect(listener.mock.calls.map(([{ paused }]) => paused)).toEqual([
        false,
        false,
        true,
      ]);
      expect(player.pause).toHaveBeenCalledTimes(1);
    });

    it("gives a whole song that won't play over to its clip, and then the next song", async () => {
      const { listener, stop } = missing();
      await playFrom("1");
      queue.addTracksToPlaylist.mockClear();
      const loading = jest.fn();
      const stopLoading = onPreviewLoading(loading);

      await streamFails();
      stopLoading();

      // The clip gets as long to be heard as the whole song did.
      expect(loading).toHaveBeenCalledWith("1");
      // The engine refuses another URL for the track it holds.
      expect(queue.addTracksToPlaylist).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining([
          expect.objectContaining({ id: "1", url: clipUrl("1") }),
        ]),
      );
      expect(player.play).toHaveBeenCalled();
      expect(listener).not.toHaveBeenCalled();

      engine.trackChange({ ...clip, id: "1", url: clipUrl("1") }, "skip");
      await streamFails();
      stop();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      // The engine counts itself paused after a failed stream.
      expect(player.play.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
        player.skipToNext.mock.invocationCallOrder[0],
      );
    });

    it("pauses at the third song in a row whose stream and clip both fail", async () => {
      const { listener, stop } = missing();
      await playFrom("1");
      for (const id of ["1", "2", "3"]) {
        if (id !== "1") await engineMovesTo(id);
        await streamFails();
        engine.trackChange({ ...clip, id, url: clipUrl(id) }, "skip");
        await streamFails();
      }
      stop();

      expect(listener.mock.calls.map(([{ paused }]) => paused)).toEqual([
        false,
        false,
        true,
      ]);
    });

    it("moves on from a song that fails partway, whose clip would only start it over", async () => {
      await playFrom("1");
      queue.createPlaylist.mockClear();

      await streamFails(90);

      expect(player.skipToNext).toHaveBeenCalledTimes(1);
      expect(queue.createPlaylist).not.toHaveBeenCalled();
    });

    it("blames no song for a stream that stops with the connection", async () => {
      const { listener, stop } = missing();
      await playFrom("1");
      queue.createPlaylist.mockClear();
      mockOffline = true;
      try {
        failPreview("1");
        await jest.advanceTimersByTimeAsync(0);
      } finally {
        mockOffline = false;
        stop();
      }

      expect(listener).not.toHaveBeenCalled();
      expect(player.skipToNext).not.toHaveBeenCalled();
      expect(queue.createPlaylist).not.toHaveBeenCalled();
    });

    it("looks the next song up once this one is 5 seconds in", async () => {
      await playFrom("1");
      engine.stateChange("playing", undefined);

      engine.progress(4, 240, false);
      await jest.advanceTimersByTimeAsync(0);
      expect(mockPrepareFullPreview).toHaveBeenCalledTimes(1);

      engine.progress(5, 240, false);
      engine.progress(6, 240, false);
      await jest.advanceTimersByTimeAsync(0);

      expect(mockPrepareFullPreview).toHaveBeenCalledTimes(2);
      expect(player.updateTracks).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "2", url: fullUrl("2") }),
      ]);
    });

    describe("once the Library has the song", () => {
      const OWNED: LibraryQueueTrack = {
        id: "900",
        title: "Song 1",
        artist: "Radiohead",
        album: "Kid A",
        streamPath: "/library/stream/12/900",
        streamFormat: "flac",
        quality: "FLAC",
        durationMs: 240_000,
        artistMbid: null,
        albumMbid: null,
        trackMbid: null,
        libraryTrackId: 900,
        libraryAlbumId: 12,
        libraryArtistId: 3,
        artworkUrl: null,
        artworkSource: "album",
      };
      const FILE =
        "https://test.example/api/library/stream/12/900?token=test-token-123";

      /** 42 seconds into the first song. */
      async function listen() {
        await playFrom("1");
        engine.stateChange("playing", undefined);
        engine.progress(42, 240, false);
        await jest.advanceTimersByTimeAsync(0);
        jest.clearAllMocks();
      }

      it("carries on from the same place in its file, in the same place in the queue", async () => {
        const { result, unmount } = await renderHook(() => useCurrentTrack());
        try {
          await act(listen);
          await act(() => playOwnedCopy("1", OWNED));

          const [, queued] = queue.addTracksToPlaylist.mock.calls[0];
          expect(queued.map(({ id }) => id)).toEqual(["1", "2", "3", "4"]);
          expect(queued[0].url).toBe(FILE);
          expect(player.seek).toHaveBeenCalledWith(42);
          expect(player.play).toHaveBeenCalled();
          expect(result.current).toMatchObject({
            id: "900",
            queueId: "1",
            audioFormat: "FLAC",
          });
          expect(result.current?.isPreview).toBeUndefined();
        } finally {
          await unmount();
        }
      });

      it("starts its file from the top after a clip, which is cut from inside the song", async () => {
        mockPrepareFullPreview.mockResolvedValue(false);
        await listen();

        await playOwnedCopy("1", OWNED);

        expect(queue.addTracksToPlaylist.mock.calls[0][1][0].url).toBe(FILE);
        expect(player.seek).not.toHaveBeenCalled();
      });

      it("leaves the queue alone once another song plays", async () => {
        await listen();
        await engineMovesTo("2");

        await playOwnedCopy("1", OWNED);

        expect(queue.createPlaylist).not.toHaveBeenCalled();
      });
    });
  });
});

describe("saved tracks", () => {
  const albumTracks = ["71", "72", "73"].map((id, index) =>
    track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
  );

  afterEach(() => {
    mockOffline = false;
    mockSavedFiles.clear();
    mockSavedQualities.clear();
    setCustomHeaders({});
  });

  it.each([
    {
      case: "the file it saved, which Aurral may since have replaced",
      saved: { audioFormat: "MP3", bitrateKbps: 320 },
      shown: { audioFormat: "MP3", bitrateKbps: 320 },
    },
    {
      case: "a save that didn't learn its bitrate, with the queue's",
      saved: { audioFormat: "FLAC", bitrateKbps: null },
      shown: { audioFormat: "FLAC", bitrateKbps: 900 },
    },
  ])("shows the format of $case", async ({ saved, shown }) => {
    const queued = track({
      id: "71",
      streamPath: "/stream/12/71",
      quality: "FLAC",
      bitrateKbps: 900,
    });
    mockSavedFiles.set("71", "/files/71.saved");
    mockSavedQualities.set("71", saved);
    const { result, unmount } = await renderHook(() => useCurrentTrack());
    try {
      await act(() => playAlbumFromTrack([queued], queued, album));

      expect(result.current).toEqual(
        expect.objectContaining({ id: "71", ...shown }),
      );
    } finally {
      await unmount();
    }
  });

  it("hands the engine a saved track's file, with no proxy headers", async () => {
    setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
    mockSavedFiles.set("72", "/files/72.flac");

    await playAlbumFromTrack(albumTracks, albumTracks[0], album);

    const [, items] = queue.addTracksToPlaylist.mock.calls[0];
    expect(items[1]).toEqual(
      expect.objectContaining({ id: "72", url: "/files/72.flac" }),
    );
    expect(items[1].extraPayload).toBeUndefined();
    // A streamed track still carries the proxy's headers.
    expect(items[0].extraPayload).toEqual(
      expect.objectContaining({
        headers: { "CF-Access-Client-Id": "proxy-id" },
      }),
    );
  });

  it("offline, queues only the saved tracks", async () => {
    mockOffline = true;
    mockSavedFiles.set("71", "/files/71.flac");
    mockSavedFiles.set("73", "/files/73.flac");

    await expect(
      playAlbumFromTrack(albumTracks, albumTracks[2], album),
    ).resolves.toBe(true);

    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-1", [
      expect.objectContaining({ id: "71" }),
      expect.objectContaining({ id: "73" }),
    ]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-1", 1);
  });

  it("offline, doesn't touch the queue for a tap on a track that isn't saved", async () => {
    mockOffline = true;
    mockSavedFiles.set("71", "/files/71.flac");

    await expect(
      playAlbumFromTrack(albumTracks, albumTracks[1], album),
    ).resolves.toBe(false);

    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  describe("saved as a smaller copy", () => {
    const flacTracks = ["71", "72", "73"].map((id, index) =>
      track({
        id,
        trackNumber: index + 1,
        streamPath: `/library/stream/12/${id}`,
        bitrateKbps: 900,
      }),
    );
    const copy = (id: string) => `/files/${id}_aac-192.aac`;
    const stream = (id: string) =>
      `https://test.example/api/library/stream/12/${id}?token=test-token-123`;
    function saveCopy(id: string) {
      mockSavedFiles.set(id, copy(id));
      mockSavedTranscodes.set(id, { format: "aac", kbps: 192 });
      mockSavedQualities.set(id, { audioFormat: "AAC", bitrateKbps: 192 });
    }
    function useProfiles(
      change: Partial<typeof DEFAULT_PLAYBACK_SETTINGS.transcoding>,
    ) {
      setPlaybackSettings({
        transcoding: { ...DEFAULT_PLAYBACK_SETTINGS.transcoding, ...change },
      });
    }
    async function queuedUrls() {
      const [, items] = queue.addTracksToPlaylist.mock.calls[0];
      return items.map((item: { url: string }) => item.url);
    }

    afterEach(async () => {
      await forgetQueue();
      mockSavedTranscodes.clear();
      setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    });

    it("shows the copy's own format while it plays", async () => {
      saveCopy("71");
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        await act(() => playAlbumFromTrack(flacTracks, flacTracks[0], album));

        expect(result.current).toEqual(
          expect.objectContaining({
            id: "71",
            audioFormat: "AAC",
            bitrateKbps: 192,
          }),
        );
        expect(result.current?.savedCopyUnused).toBeUndefined();
      } finally {
        await unmount();
      }
    });

    it("plays the copy online even when Wi-Fi asks for the original", async () => {
      saveCopy("72");

      await playAlbumFromTrack(flacTracks, flacTracks[0], album);

      expect(await queuedUrls()).toEqual([
        stream("71"),
        copy("72"),
        stream("73"),
      ]);
    });

    it("streams it instead with Always Play Saved Copies off", async () => {
      useProfiles({ playSavedCopies: false });
      saveCopy("72");

      await playAlbumFromTrack(flacTracks, flacTracks[0], album);

      expect(await queuedUrls()).toEqual([
        stream("71"),
        stream("72"),
        stream("73"),
      ]);
    });

    it("with it off, still plays a copy as good as the profile asks for", async () => {
      useProfiles({
        playSavedCopies: false,
        wifi: { format: "aac", kbps: 128, losslessOnly: false },
      });
      saveCopy("71");

      await playAlbumFromTrack(flacTracks, flacTracks[0], album);

      expect((await queuedUrls())[0]).toBe(copy("71"));
    });

    it("with it off, plays the copy offline", async () => {
      useProfiles({ playSavedCopies: false });
      saveCopy("71");
      mockOffline = true;

      await playAlbumFromTrack(flacTracks, flacTracks[0], album);

      expect(await queuedUrls()).toEqual([copy("71")]);
    });

    it("doesn't mark the stream as saved when the copy is passed over", async () => {
      useProfiles({ playSavedCopies: false });
      saveCopy("71");
      const { result, unmount } = await renderHook(() => useCurrentTrack());
      try {
        await act(() => playAlbumFromTrack(flacTracks, flacTracks[0], album));

        expect(result.current).toEqual(
          expect.objectContaining({
            id: "71",
            audioFormat: "FLAC",
            savedCopyUnused: true,
          }),
        );
      } finally {
        await unmount();
      }
    });

    it("moves a queued track onto its new saved copy, but not the one playing", async () => {
      await playAlbumFromTrack(flacTracks, flacTracks[0], album);
      player.updateTracks.mockClear();

      saveCopy("71");
      saveCopy("72");
      mockSavedListeners.forEach((listener) => listener(["71", "72"]));
      await new Promise((resolve) => setImmediate(resolve));

      expect(player.updateTracks).toHaveBeenCalledTimes(1);
      expect(player.updateTracks).toHaveBeenCalledWith([
        expect.objectContaining({ id: "72", url: copy("72") }),
      ]);
    });

    it("tells the saved library which track plays, so its old copy stays", async () => {
      await playAlbumFromTrack(flacTracks, flacTracks[1], album);

      expect(mockSetPlayingTrack).toHaveBeenLastCalledWith("72");
    });
  });
});

describe("setQueuedAlbumCovers", () => {
  const COVER = "https://img.example/kid-a.jpg";

  function queued(
    id: string,
    albumMbid: string,
    artwork: string | null = null,
  ) {
    return {
      ...clip,
      id,
      url: `https://test.example/api/playlists/stream/${id}`,
      artwork,
      streamPath: `/playlists/stream/${id}`,
      coverPath: null,
      trackMbid: null,
      artistMbid: null,
      albumMbid,
      favorite: null,
    };
  }

  async function queuedCovers() {
    const { result } = await renderHook(() => useQueue());
    return result.current.items.map((item) => item.artwork);
  }

  it("gives the album's tracks their cover, in the app and on the lock screen", async () => {
    await playQueueFrom(
      [queued("a", "album-1"), queued("b", "album-1"), queued("c", "album-2")],
      "a",
      album,
    );

    await setQueuedAlbumCovers(new Map([["album-1", COVER]]));

    const { result } = await renderHook(() => useCurrentTrack());
    expect(result.current?.artwork).toBe(COVER);
    expect(await queuedCovers()).toEqual([COVER, COVER, null]);
    // The same URLs, or the engine would refuse the change for the playing track.
    expect(player.updateTracks).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "a",
        artwork: COVER,
        url: "https://test.example/api/playlists/stream/a",
      }),
      expect.objectContaining({ id: "b", artwork: COVER }),
    ]);
  });

  it("keeps the covers when shuffle restores the original order", async () => {
    await playQueueFrom(
      [queued("a", "album-1"), queued("b", "album-1")],
      "a",
      album,
    );
    await setShuffle(true);

    await setQueuedAlbumCovers(new Map([["album-1", COVER]]));
    await setShuffle(false);

    expect(await queuedCovers()).toEqual([COVER, COVER]);
  });

  it("leaves a track that already has one", async () => {
    const own = "https://img.example/own.jpg";
    await playQueueFrom([queued("a", "album-1", own)], "a", album);

    await setQueuedAlbumCovers(new Map([["album-1", COVER]]));

    expect(await queuedCovers()).toEqual([own]);
    expect(player.updateTracks).not.toHaveBeenCalled();
  });

  it("does nothing for an album that's no longer queued", async () => {
    await playQueueFrom([queued("a", "album-1")], "a", album);

    await setQueuedAlbumCovers(new Map([["album-9", COVER]]));

    expect(await queuedCovers()).toEqual([null]);
    expect(player.updateTracks).not.toHaveBeenCalled();
  });
});

describe("refreshQueueUrls", () => {
  const albumTracks = [
    track({ id: "71", trackNumber: 1, streamPath: "/stream/12/71" }),
    track({ id: "72", trackNumber: 2, streamPath: "/stream/12/72" }),
  ];

  beforeEach(async () => {
    await forgetQueue();
    await playAlbumFromTrack(albumTracks, albumTracks[1], album);
    jest.clearAllMocks();
    queue.createPlaylist.mockResolvedValue("playlist-2");
  });

  it("rebuilds the queue on the new token, on the same track", async () => {
    setAuthToken("new-token");

    await refreshQueueUrls();

    expect(queue.addTracksToPlaylist).toHaveBeenCalledWith("playlist-2", [
      expect.objectContaining({
        id: "71",
        url: "https://test.example/api/stream/12/71?token=new-token",
      }),
      expect.objectContaining({
        id: "72",
        url: "https://test.example/api/stream/12/72?token=new-token",
      }),
    ]);
    expect(queue.loadPlaylist).toHaveBeenCalledWith("playlist-2", 1);
  });

  it("does nothing while the token is the same", async () => {
    await refreshQueueUrls();

    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  it("keeps the queue as it is after sign-out, with no token to give it", async () => {
    setAuthToken(null);

    await refreshQueueUrls();

    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  it("has nothing to rebuild once sign-out has forgotten the queue", async () => {
    await forgetQueue();
    jest.clearAllMocks();
    setAuthToken("next-accounts-token");

    await refreshQueueUrls();

    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  it("leaves a preview clip alone, since it has no stream path to re-sign", async () => {
    await forgetQueue();
    await playItem(clip);
    jest.clearAllMocks();
    setAuthToken("new-token");

    await refreshQueueUrls();

    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });
});

describe("fetching ahead", () => {
  const albumTracks = ["71", "72", "73", "74", "75"].map((id, index) =>
    track({ id, trackNumber: index + 1, streamPath: `/stream/12/${id}` }),
  );

  /** What the player last asked to have fetched, and the track playing. */
  function lastWindow() {
    const calls = mockSetPrefetchWindow.mock.calls;
    const [tracks, playing] = calls[calls.length - 1];
    return { ids: tracks.map((t: { id: string }) => t.id), playing };
  }

  beforeAll(() => {
    // The facade listens for settings and files once it's wired.
    onTrackStarted(() => {})();
  });

  beforeEach(async () => {
    await forgetQueue();
  });

  afterEach(async () => {
    setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    await setRepeatMode("off");
    mockSavedFiles.clear();
    mockCachedFiles.clear();
  });

  it("names the tracks up next, as the queue stands, and not the one playing", async () => {
    await playAlbumFromTrack(albumTracks, albumTracks[1], album);
    expect(lastWindow()).toEqual({ ids: ["73"], playing: "72" });

    setPlaybackSettings({ prefetchAhead: 3 });
    expect(lastWindow().ids).toEqual(["73", "74", "75"]);

    await playNextInQueue(
      [track({ id: "81", streamPath: "/stream/13/81" })],
      album,
    );
    expect(lastWindow().ids).toEqual(["81", "73", "74"]);

    setPlaybackSettings({ prefetchAhead: 0 });
    expect(lastWindow()).toEqual({ ids: [], playing: "72" });
  });

  it("wraps around under repeat all, and leaves out tracks saved offline", async () => {
    mockSavedFiles.set("71", "/files/71.flac");
    setPlaybackSettings({ prefetchAhead: 3 });
    await playAlbumFromTrack(albumTracks, albumTracks[4], album);
    expect(lastWindow().ids).toEqual([]);

    await setRepeatMode("all");

    expect(lastWindow().ids).toEqual(["72", "73"]);
  });

  it("moves a queued track onto its file once fetched, and back to its stream once evicted", async () => {
    await playAlbumFromTrack(albumTracks.slice(0, 3), albumTracks[0], album);
    jest.clearAllMocks();

    mockCachedFiles.set("71", "/cache/71.flac");
    mockCachedFiles.set("72", "/cache/72.flac");
    mockCacheListeners.forEach((listener) => listener(["71", "72"]));
    await new Promise((resolve) => setImmediate(resolve));

    // The playing track stays as the engine holds it.
    expect(player.updateTracks).toHaveBeenCalledTimes(1);
    expect(player.updateTracks).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: "72", url: "/cache/72.flac" }),
    ]);

    mockCachedFiles.delete("72");
    mockCacheListeners.forEach((listener) => listener(["72"]));
    await new Promise((resolve) => setImmediate(resolve));

    expect(player.updateTracks).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: "72",
        url: "https://test.example/api/stream/12/72?token=test-token-123",
      }),
    ]);
  });
});

describe("queue length", () => {
  const ids = Array.from({ length: 30 }, (_, i) => String(i + 1));
  const albumTracks = ids.map((id) =>
    track({ id, trackNumber: Number(id), streamPath: `/stream/12/${id}` }),
  );
  const byNumber = (a: string, b: string) => Number(a) - Number(b);

  // A stateful stand-in for the engine playlist.
  let playlistIds: string[] = [];

  beforeEach(async () => {
    await forgetQueue();
    playlistIds = [];
    queue.addTracksToPlaylist.mockImplementation((_, tracks) => {
      playlistIds = tracks.map((t) => t.id);
      return Promise.resolve();
    });
    queue.reorderTrackInPlaylist.mockImplementation((_, trackId, newIndex) => {
      playlistIds.splice(playlistIds.indexOf(trackId), 1);
      playlistIds.splice(newIndex, 0, trackId);
      return Promise.resolve();
    });
    setPlaybackSettings({ queueLimit: 25 });
  });

  afterEach(async () => {
    setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    await setShuffle(false);
  });

  it("loads at most that many tracks, from the tapped one on", async () => {
    await playAlbumFromTrack(albumTracks, albumTracks[2], album);

    expect(playlistIds).toEqual(ids.slice(2, 27));
    expect(queue.loadPlaylist).toHaveBeenLastCalledWith("playlist-1", 0);
  });

  it("under shuffle, starts with the tapped track, and unshuffle puts the rest in album order", async () => {
    await setShuffle(true);
    await playAlbumFromTrack(albumTracks, albumTracks[9], album);

    expect(playlistIds).toHaveLength(25);
    expect(playlistIds[0]).toBe("10");
    const drawn = [...playlistIds];

    await setShuffle(false);

    expect(playlistIds).toEqual([...drawn].sort(byNumber));
  });
});

describe("playlist plays", () => {
  it("marks a playlist played when its queue starts, and not a flow", async () => {
    const song: PlayerTrack = {
      ...clip,
      id: "job-1",
      streamPath: "/playlists/stream/job-1",
      coverPath: null,
      trackMbid: null,
      artistMbid: null,
      albumMbid: null,
      favorite: null,
    };

    await playQueueFrom(
      [song],
      song.id,
      collectionPlayerContext({ kind: "flow", id: "flow-1", name: "Weekly" }),
    );
    await playQueueFrom(
      [song],
      song.id,
      collectionPlayerContext({ kind: "shared", id: "pl-1", name: "Gym" }),
    );

    const { result } = await renderHook(() => usePlaylistPlays());
    await waitFor(() => expect(Object.keys(result.current)).toEqual(["pl-1"]));
  });
});
