import type * as Testing from "@testing-library/react-native/pure";
import { IS_ANDROID } from "@/constants/platform";
import type * as SavedLibrary from "@/lib/offline/saved-library";
import type * as FakeFileSystem from "@/test-support/expo-file-system";
import type { FakeStorageVolumes } from "@/test-support/storage-volumes";
import type { FakeSystemDownloads } from "@/test-support/system-downloads";
import type { PlayerTrack } from "@/lib/player/track-item";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import type { Track } from "@/lib/types/library";

let mockGatewayRunning = false;
jest.mock("@/lib/tailscale", () => ({
  isGatewayRunning: () => mockGatewayRunning,
}));
// Android saves through the system's DownloadManager; iOS never asks for it.
jest.mock("@/modules/system-downloads", () => ({
  __esModule: true,
  default:
    require("@/test-support/system-downloads").createFakeSystemDownloads(),
}));
// Reads a value Android's AsyncStorage can't read back. Finds none unless a
// test says otherwise.
jest.mock("@/modules/async-storage-reader", () => ({
  __esModule: true,
  default: { readAsync: jest.fn(async () => null) },
}));
// No SD card unless a test inserts one.
jest.mock("@/modules/storage-volumes", () => ({
  __esModule: true,
  default: require("@/test-support/storage-volumes").createFakeStorageVolumes(),
}));

// The lyrics lookup stands in for the server. It answers none unless a test
// says otherwise.
const mockGetLyrics = jest.fn();
jest.mock("@/lib/api/lyrics", () => ({
  getLyrics: (lookup: unknown) => mockGetLyrics(lookup),
}));
// A playlist's songs as the server lists them now.
const mockGetPlaylistJobs = jest.fn();
jest.mock("@/lib/api/flow", () => ({
  ...jest.requireActual("@/lib/api/flow"),
  getPlaylistJobs: (playlistId: string) => mockGetPlaylistJobs(playlistId),
}));
beforeEach(() => {
  mockGetLyrics.mockReset().mockResolvedValue(null);
  mockGetPlaylistJobs.mockReset().mockResolvedValue([]);
});

// The saved library and the fake disk both keep module state. Each test loads
// fresh copies, as a cold start would, after seeding what a restart finds.
let lib: typeof SavedLibrary;
// Loaded with the store, so its hooks and the renderer share one React.
let renderHook: typeof Testing.renderHook;
let act: typeof Testing.act;
let cleanup: typeof Testing.cleanup | null = null;

// The first load compiles the store's whole module graph, which on a busy CI
// runner outlasts a test's 5 s timeout. Later loads reuse the compiled code.
beforeAll(() => {
  require("@/lib/offline/saved-library");
  require("@testing-library/react-native/pure");
}, 60_000);

afterEach(async () => {
  jest.useRealTimers();
  await cleanup?.();
  mockGatewayRunning = false;
  require("@/test-support/system-downloads").resetFakeSystemDownloads();
  require("@/test-support/storage-volumes").resetFakeStorageVolumes();
});
let fs: typeof FakeFileSystem;
let systemDownloads: FakeSystemDownloads;
let volumes: FakeStorageVolumes;
let storage: {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  getAllKeys: () => Promise<readonly string[]>;
};
let network: {
  getNetworkStateAsync: jest.Mock;
  addNetworkStateListener: jest.Mock;
};

const SERVER = "https://music.example";
const DIRECTORY = "file:///documents/saved-offline";
/** The first account's record, beside its saves. */
const RECORD = "file:///documents/saved-offline.json";
const CARD = {
  id: "1234-ABCD",
  label: "SanDisk SD card",
  uri: "file:///storage/1234-ABCD/Android/data/pocket/files",
};
const CARD_DIRECTORY = `${CARD.uri}/saved-offline`;
const CARD_PATH = "/storage/1234-ABCD/Android/data/pocket/files/saved-offline";

function start({
  record,
  files = {},
  cardFiles = {},
  cards = [],
  offline = false,
  metered = false,
}: {
  record?: unknown;
  files?: Record<string, number>;
  /** By path within Pocket's folder on the SD card, in or not. */
  cardFiles?: Record<string, number>;
  /** SD cards in at launch. */
  cards?: (typeof CARD)[];
  offline?: boolean;
  /** On cellular data. */
  metered?: boolean;
} = {}) {
  jest.resetModules();

  storage = require("@react-native-async-storage/async-storage");
  network = require("expo-network");
  fs = require("@/test-support/expo-file-system");
  systemDownloads = require("@/modules/system-downloads").default;
  volumes = require("@/modules/storage-volumes").default;
  const client = require("@/lib/api/client");
  // The pure entry registers no hooks of its own, so it can load mid-test.
  ({
    renderHook,
    act,
    cleanup,
  } = require("@testing-library/react-native/pure"));

  client.setBaseUrl(SERVER);
  client.setAuthToken("token-1");
  client.setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
  if (record) fs.writeFakeText(RECORD, JSON.stringify(record));
  for (const [name, bytes] of Object.entries(files)) {
    fs.writeFakeFile(`${DIRECTORY}/${name}`, bytes);
  }
  for (const [path, bytes] of Object.entries(cardFiles)) {
    fs.writeFakeFile(`${CARD.uri}/${path}`, bytes);
  }
  cards.forEach(volumes.insert);
  network.getNetworkStateAsync.mockResolvedValue({
    isConnected: !offline,
    isInternetReachable: !offline,
    isMetered: metered,
  });

  lib = require("@/lib/offline/saved-library");
  return client;
}

/** The record as the last write left it. */
function savedRecord(): string | null {
  return fs.fakeFileText(RECORD);
}

/** Lets the store's storage reads, writes and download hand-offs land. */
async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function track(id: string, overrides: Partial<Track> = {}): Track {
  return {
    id,
    mbid: `mb-${id}`,
    trackName: `Track ${id}`,
    title: `Track ${id}`,
    trackNumber: Number(id) % 10,
    hasFile: true,
    size: 1_000,
    quality: "FLAC",
    streamPath: `/library/stream/12/${id}`,
    streamFormat: "flac",
    ...overrides,
  };
}

const route = {
  title: "Kid A",
  artistName: "Radiohead",
  artistMbid: "artist-mb",
  albumMbid: "album-mb",
  coverUrl: "",
  libraryAlbumId: "12",
  artistId: "",
};

async function saveAndFinish(ref: string, tracks: Track[]) {
  lib.saveAlbum({ ref, route, tracks });
  await settle();
  // The system's downloaders take a batch; each finish can start more.
  while (fs.downloads.some((download) => !download.cancelled)) {
    const pending = fs.downloads.splice(0);
    pending.forEach((download) => download.finish(1_000));
    await settle();
  }
}

describe("saving an album", () => {
  it("downloads its tracks with the session's URL and the proxy headers, then plays them from the phone", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({
      ref: "12",
      route,
      tracks: [
        track("71"),
        track("72", { streamFormat: "mp3", size: 2_000 }),
        track("73", { streamPath: null }),
      ],
    });
    await settle();

    expect(fs.downloads[0]).toMatchObject({
      url: `${SERVER}/api/library/stream/12/71?token=token-1`,
      destination: `${DIRECTORY}/71.flac`,
      headers: { "CF-Access-Client-Id": "proxy-id" },
    });
    expect(lib.savedFilePath("71")).toBeNull();

    fs.downloads[0].finish(1_000);
    await settle();
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
    // The extension follows the file's format, which iOS needs to play it.
    expect(fs.downloads[1].destination).toBe(`${DIRECTORY}/72.mp3`);

    fs.downloads[1].finish(2_000);
    await settle();
    expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.mp3");
    // A track with no file on the server is never asked for.
    expect(fs.downloads).toHaveLength(2);
  });

  it("saves an ALAC track as Aurral's FLAC copy on Android, which can't decode ALAC", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({
      ref: "12",
      route,
      tracks: [track("71", { quality: "ALAC", streamFormat: "m4a" })],
    });
    await settle();

    expect(fs.downloads[0]).toMatchObject(
      IS_ANDROID
        ? {
            url: `${SERVER}/api/library/stream/12/71?format=flac&token=token-1`,
            destination: `${DIRECTORY}/71.flac`,
          }
        : {
            url: `${SERVER}/api/library/stream/12/71?token=token-1`,
            destination: `${DIRECTORY}/71.m4a`,
          },
    );
  });

  // The gateway's loopback port answers only while Pocket runs. The system's
  // downloaders carry on after it stops, with nothing in the app to ask for
  // the next file, so they're handed a batch.
  it.each([
    [false, "background", 2],
    [true, "foreground", 1],
  ])(
    "with the Tailscale gateway running %s, downloads in a %s session, %d at a time",
    async (running, session, atOnce) => {
      mockGatewayRunning = running;
      start();
      lib.setSavedLibraryUser(1);
      lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
      await settle();

      expect(fs.downloads).toHaveLength(atOnce);
      expect(fs.downloads[0]).toMatchObject({
        destination: `${DIRECTORY}/71.flac`,
        sessionType: session,
      });
    },
  );

  it("writes no session token to the phone", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71"), track("72")]);

    const record = savedRecord();
    expect(record).toContain("/library/stream/12/71");
    expect(record).not.toContain("token-1");
  });
});

describe("accounts", () => {
  it("keeps one account's saves from another, and gives them back when it returns", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);

    lib.setSavedLibraryUser(2);
    await settle();
    const { result } = await renderHook(() => lib.useSavedItems());
    expect(result.current).toEqual([]);
    expect(lib.savedFilePath("71")).toBeNull();

    // Signed out: nothing shows, and nothing is deleted.
    await act(async () => {
      lib.setSavedLibraryUser(null);
      await settle();
    });
    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(true);

    await act(async () => {
      lib.setSavedLibraryUser(1);
      await settle();
    });
    expect(result.current.map((save) => save.item.id)).toEqual(["12"]);
    expect(lib.savedFilePath("71")).not.toBeNull();
  });
});

describe("removing a save", () => {
  it("deletes the files only it held, and keeps ones another save holds", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71"), track("72")]);
    await saveAndFinish("13", [track("72"), track("74")]);

    await lib.removeSaved("album", "12");

    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
    expect(fs.fakeFileExists(`${DIRECTORY}/72.flac`)).toBe(true);
    expect(lib.savedFilePath("71")).toBeNull();
    expect(lib.savedFilePath("72")).not.toBeNull();
  });

  it("stops a download in progress", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
    await settle();

    await lib.removeSaved("album", "12");
    await settle();

    expect(fs.downloads).not.toHaveLength(0);
    expect(fs.downloads.filter((download) => !download.cancelled)).toEqual([]);
  });
});

describe("a song saved on its own", () => {
  const song = {
    id: "71",
    title: "Track 71",
    artist: "Radiohead",
    album: "Kid A",
    duration: 0,
    url: "https://music.example/stream",
    artwork: null,
    streamPath: "/library/stream/12/71",
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    audioFormat: "AAC",
  };

  it("is named for its codec's container, so iOS can play it", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveSong(song);
    await settle();

    expect(fs.downloads[0].destination).toBe(`${DIRECTORY}/71.m4a`);
  });

  it("stays on the phone when the album that also holds it goes", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71"), track("72")]);
    lib.saveSong(song);
    await settle();
    // Already on the phone with the album, so nothing is fetched again.
    expect(fs.downloads).toHaveLength(0);

    await lib.removeSaved("album", "12");

    expect(lib.savedFilePath("71")).not.toBeNull();
    expect(lib.savedFilePath("72")).toBeNull();
  });
});

describe("a refused session", () => {
  it("waits for a new token, then asks for the same files with it", async () => {
    const client = start();
    lib.setSavedLibraryUser(1);
    const refused = jest.fn();
    lib.onSaveRefused(refused);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
    await settle();

    fs.downloads[0].fail("server returned HTTP 401");
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
    // The server may have refused only that file, so the rest carry on.
    expect(fs.downloads.some((download) => download.cancelled)).toBe(false);

    // Refused too, they wait for the same new token.
    fs.downloads
      .slice(1)
      .forEach((download) => download.fail("server returned HTTP 401"));
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
    const asked = fs.downloads.length;

    client.setAuthToken("token-2");
    lib.resumeSaving();
    await settle();

    expect(fs.downloads.slice(asked).map((download) => download.url)).toEqual(
      ["71", "72"].map(
        (id) => `${SERVER}/api/library/stream/12/${id}?token=token-2`,
      ),
    );
  });
});

describe("a file the server has lost", () => {
  it("leaves the album incomplete until Try Again asks once more", async () => {
    start();
    lib.setSavedLibraryUser(1);
    const { result } = await renderHook(() =>
      lib.useSavedStatus("album", "12"),
    );

    await act(async () => {
      lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
      await settle();
      fs.downloads[0].fail("HTTP 404");
      await settle();
      fs.downloads[1].finish(1_000);
      await settle();
    });
    expect(result.current).toMatchObject({
      state: "incomplete",
      saved: 1,
      failed: 1,
    });

    await act(async () => {
      lib.retrySaved("album", "12");
      await settle();
    });
    expect(fs.downloads[2].destination).toBe(`${DIRECTORY}/71.flac`);
    expect(result.current?.state).toBe("saving");
  });
});

describe("a busy server", () => {
  it("gets another go at the same file after a moment", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
    await settle();

    fs.downloads[0].fail("HTTP 503");
    await new Promise((resolve) => setTimeout(resolve, 2_100));
    await settle();

    expect(fs.downloads.at(-1)?.destination).toBe(`${DIRECTORY}/71.flac`);
  }, 10_000);

  it("spends one file's try per wait, not every file's, when all of them fail", async () => {
    jest.useFakeTimers();
    // settle() waits on setImmediate, which the fake timers hold.
    const flush = async () => {
      for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(0);
    };
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
    await flush();

    let seen = 0;
    for (let round = 0; round < 3; round++) {
      const going = fs.downloads.slice(seen);
      seen = fs.downloads.length;
      going.forEach((download) => download.fail("HTTP 503"));
      await flush();
      await jest.advanceTimersByTimeAsync(2_100);
      await flush();
    }

    // 71 has used its tries; 72, which only waited with it, goes again.
    expect(
      fs.downloads.slice(seen).map((download) => download.destination),
    ).toEqual([`${DIRECTORY}/72.flac`]);
  });
});

describe("with no connection", () => {
  it("waits, and carries on once the connection is back", async () => {
    start({ offline: true });
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    expect(fs.downloads).toHaveLength(0);

    const [[onChange]] = network.addNetworkStateListener.mock.calls;
    onChange({ isConnected: true, isInternetReachable: true });
    await settle();

    expect(fs.downloads).toHaveLength(1);
  });
});

describe("with Wi-Fi Only on", () => {
  it("waits out cellular, and stops the saves going when the phone moves onto it", async () => {
    start({ metered: true });
    require("@/lib/player/playback-settings").setPlaybackSettings({
      wifiOnly: true,
    });
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
    await settle();
    expect(fs.downloads).toHaveLength(0);

    const [[onChange]] = network.addNetworkStateListener.mock.calls;
    onChange({ isConnected: true, isMetered: false });
    await settle();
    const asked = fs.downloads.length;
    expect(asked).toBeGreaterThan(0);

    onChange({ isConnected: true, isMetered: true });
    await settle();
    // DownloadManager, told to keep off cellular, holds its own and keeps
    // what each has so far.
    expect(fs.downloads.every((download) => download.cancelled)).toBe(
      !IS_ANDROID,
    );
    expect(fs.downloads).toHaveLength(asked);
    expect(lib.savedFilePath("71")).toBeNull();
  });

  // As when a batch finished with the phone locked and the app wakes on
  // cellular: the stop comes before the app has heard the file is whole.
  it("keeps a file that was whole before the stop was heard", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();

    const [[onChange]] = network.addNetworkStateListener.mock.calls;
    fs.downloads[0].finish(1_000);
    require("@/lib/player/playback-settings").setPlaybackSettings({
      wifiOnly: true,
    });
    onChange({ isConnected: true, isMetered: true });
    await settle();

    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
  });

  // Android holds the download itself, which still holds with Pocket stopped.
  (IS_ANDROID ? it : it.skip)(
    "asks DownloadManager again to keep off cellular once Wi-Fi Only is on",
    async () => {
      start();
      lib.setSavedLibraryUser(1);
      lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
      await settle();
      expect(fs.downloads[0].allowMetered).toBe(true);

      require("@/lib/player/playback-settings").setPlaybackSettings({
        wifiOnly: true,
      });
      await settle();

      expect(fs.downloads[0].cancelled).toBe(true);
      expect(fs.downloads[1]).toMatchObject({
        destination: `${DIRECTORY}/71.flac`,
        allowMetered: false,
      });
    },
  );
});

// Android's DownloadManager connects as itself, so it can't reach every server
// Pocket can.
(IS_ANDROID ? describe : describe.skip)(
  "with a server DownloadManager can't reach",
  () => {
    const album = {
      ref: "12",
      route,
      tracks: [track("71"), track("72"), track("73")],
    };
    /** Files going now, and whether DownloadManager has each. */
    const going = () =>
      fs.downloads
        .filter((download) => !download.cancelled)
        .map((download) => ({
          name: download.destination.split("/").at(-1),
          system: download.allowMetered !== undefined,
        }));
    /** Finishes Pocket's own downloads, which go one at a time. */
    async function finishEach(count: number) {
      for (let i = 0; i < count; i++) {
        expect(going()).toHaveLength(1);
        fs.downloads.splice(0).at(-1)!.finish(1_000);
        await settle();
      }
    }
    /** What the server says when Pocket asks for a file itself. */
    function answer(status: number | "nothing") {
      const { fetch } = require("expo/fetch");
      const body = { cancel: jest.fn().mockResolvedValue(undefined) };
      if (status === "nothing") fetch.mockRejectedValue(new Error("Timed out"));
      else fetch.mockResolvedValue({ ok: status < 400, status, body });
      return { fetch: fetch as jest.Mock, body };
    }

    it("saves the files itself, one at a time", async () => {
      start();
      systemDownloads.putServersOutOfReach();
      lib.setSavedLibraryUser(1);
      lib.saveAlbum(album);
      await settle();

      expect(going()).toEqual([{ name: "71.flac", system: false }]);
      await finishEach(3);
      expect(lib.savedFilePath("73")).toBe("/documents/saved-offline/73.flac");
    });

    it("takes over files DownloadManager only keeps retrying, once the server answers Pocket", async () => {
      start();
      const { fetch, body } = answer(200);
      lib.setSavedLibraryUser(1);
      lib.saveAlbum(album);
      await settle();
      expect(going().map((download) => download.system)).toEqual([
        true,
        true,
        true,
      ]);

      systemDownloads.getStuck();
      await settle();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(body.cancel).toHaveBeenCalledTimes(1);
      expect(await systemDownloads.listAsync()).toEqual([]);
      expect(going()).toEqual([{ name: "71.flac", system: false }]);
      await finishEach(3);
      expect(lib.savedFilePath("73")).toBe("/documents/saved-offline/73.flac");

      lib.saveAlbum({ ref: "13", route, tracks: [track("81")] });
      await settle();
      expect(going()).toEqual([{ name: "81.flac", system: false }]);
    });

    it.each(["nothing", 503] as const)(
      "leaves DownloadManager to wait out a server that answers Pocket with %s",
      async (status) => {
        start();
        answer(status);
        lib.setSavedLibraryUser(1);
        lib.saveAlbum(album);
        await settle();

        systemDownloads.getStuck();
        await settle();

        expect(going().map((download) => download.system)).toEqual([
          true,
          true,
          true,
        ]);
      },
    );

    it("leaves a file that was coming to DownloadManager, unless the phone has moved out of its reach", async () => {
      start();
      answer(206);
      lib.setSavedLibraryUser(1);
      lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
      await settle();

      systemDownloads.getStuck(400);
      await settle();
      expect(going()).toEqual([{ name: "71.flac", system: true }]);

      systemDownloads.putServersOutOfReach();
      systemDownloads.getStuck(400);
      await settle();
      expect(going()).toEqual([{ name: "71.flac", system: false }]);
    });

    it("keeps what the last run finished, and saves again what it left stuck", async () => {
      const files = Object.fromEntries(
        ["71", "72", "73"].map((id) => [
          id,
          {
            streamPath: `/library/stream/12/${id}`,
            name: `${id}.flac`,
            expectedBytes: 1_000,
            bytes: null,
            failed: false,
          },
        ]),
      );
      start({
        record: {
          version: 1,
          items: [{ kind: "album", id: "12", userId: 1, savedAt: 1, ...album }],
          files,
        },
      });
      systemDownloads.putServersOutOfReach();
      systemDownloads.leftover(`${DIRECTORY}/71.flac`, "paused");
      systemDownloads.leftover(`${DIRECTORY}/72.flac`, "successful", {
        bytes: 1_000,
      });
      systemDownloads.leftover(`${DIRECTORY}/73.flac`, "paused");
      lib.setSavedLibraryUser(1);
      await settle();

      const left = await systemDownloads.listAsync();
      expect(left.map((download) => download.destination)).toEqual([
        `${DIRECTORY}/72.flac`,
      ]);
      await finishEach(2);
      expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.flac");
      expect(lib.savedFilePath("73")).toBe("/documents/saved-offline/73.flac");
      expect(await systemDownloads.listAsync()).toEqual([]);
    });
  },
);

// Android only: iOS has no SD card.
(IS_ANDROID ? describe : describe.skip)("on an SD card", () => {
  function saveTo(volume: string | null) {
    require("@/lib/player/playback-settings").setPlaybackSettings({
      saveVolume: volume,
    });
  }

  const savedOnCard = (name: string) => ({
    streamPath: `/library/stream/12/${name}`,
    name: `${name}.flac`,
    expectedBytes: 1_000,
    bytes: 1_000,
    failed: false,
    volume: CARD.id,
  });

  it("saves new files to the chosen card, and leaves the ones already saved where they are", async () => {
    start({ cards: [CARD] });
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);

    saveTo(CARD.id);
    await saveAndFinish("13", [track("72")]);

    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
    expect(lib.savedFilePath("72")).toBe(`${CARD_PATH}/72.flac`);
    expect(fs.fakeFileExists(`${CARD_DIRECTORY}/72.flac`)).toBe(true);
    const record = JSON.parse(savedRecord()!);
    expect(record.files["72"].volume).toBe(CARD.id);
  });

  it("starts a file on its way to the old place again at the new one", async () => {
    start({ cards: [CARD] });
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    expect(fs.downloads[0].destination).toBe(`${DIRECTORY}/71.flac`);

    saveTo(CARD.id);
    await settle();

    expect(fs.downloads[0].cancelled).toBe(true);
    expect(fs.downloads[1].destination).toBe(`${CARD_DIRECTORY}/71.flac`);
  });

  it("with the chosen card out, waits for it to save", async () => {
    start();
    saveTo(CARD.id);
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    const { result } = await renderHook(() =>
      lib.useSavedStatus("album", "12"),
    );

    expect(fs.downloads).toHaveLength(0);
    expect(result.current).toMatchObject({
      state: "waiting",
      waitsForCard: true,
    });

    await act(async () => {
      volumes.insert(CARD);
      await settle();
    });
    expect(fs.downloads[0].destination).toBe(`${CARD_DIRECTORY}/71.flac`);
    expect(result.current).toMatchObject({
      state: "saving",
      waitsForCard: false,
    });
  });

  it("counts a card's songs as not saved while it's out, holds what was saving for it, and gives it all back when it's in", async () => {
    start({ cards: [CARD] });
    saveTo(CARD.id);
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    lib.saveAlbum({ ref: "13", route, tracks: [track("72")] });
    await settle();
    const { result } = await renderHook(() =>
      lib.useSavedStatus("album", "12"),
    );

    await act(async () => {
      volumes.remove(CARD.id);
      await settle();
    });
    expect(lib.savedFilePath("71")).toBeNull();
    expect(result.current).toMatchObject({
      state: "waiting",
      saved: 0,
      waitsForCard: true,
    });
    expect(fs.downloads.every((download) => download.cancelled)).toBe(true);

    const asked = fs.downloads.length;
    await act(async () => {
      volumes.insert(CARD);
      await settle();
    });
    expect(lib.savedFilePath("71")).toBe(`${CARD_PATH}/71.flac`);
    expect(result.current?.state).toBe("saved");
    expect(fs.downloads[asked].destination).toBe(`${CARD_DIRECTORY}/72.flac`);
  });

  // Android can report the failed write before it reports the card gone.
  it("waits for the card when a download to it fails because it's out", async () => {
    start({ cards: [CARD] });
    saveTo(CARD.id);
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();

    volumes.removeUnheard(CARD.id);
    fs.downloads[0].fail("DownloadManager error 1007");
    await settle();
    const { result } = await renderHook(() =>
      lib.useSavedStatus("album", "12"),
    );

    expect(result.current).toMatchObject({
      state: "waiting",
      failed: 0,
      waitsForCard: true,
    });
    expect(fs.downloads).toHaveLength(1);
  });

  it("at launch, keeps a card's songs for when it's in, then saves again one it lost and deletes files it doesn't know", async () => {
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: [track("71"), track("72")],
          },
        ],
        files: { "71": savedOnCard("71"), "72": savedOnCard("72") },
      },
      cardFiles: {
        "saved-offline/71.flac": 1_000,
        "saved-offline/99.flac": 500,
      },
    });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(lib.savedFilePath("71")).toBeNull();
    expect(fs.downloads).toHaveLength(0);
    expect(fs.fakeFileExists(`${CARD_DIRECTORY}/99.flac`)).toBe(true);

    volumes.insert(CARD);
    await settle();

    expect(lib.savedFilePath("71")).toBe(`${CARD_PATH}/71.flac`);
    expect(lib.savedFilePath("72")).toBeNull();
    // Saves go to internal storage, as chosen now.
    expect(fs.downloads.map((download) => download.destination)).toEqual([
      `${DIRECTORY}/72.flac`,
    ]);
    expect(fs.fakeFileExists(`${CARD_DIRECTORY}/99.flac`)).toBe(false);
  });

  it("deletes the folder of a server whose saves went while the card was out", async () => {
    start({
      cards: [CARD],
      cardFiles: {
        "saved-offline.2/81.flac": 1_000,
        "saved-offline.3/91.flac": 1_000,
        "saved-offline.4/95.flac": 1_000,
        "saved-offline-incoming/saved-offline-71.flac": 1_000,
      },
    });
    // Servers 3 and 4 still have saves. Server 4's record is still where an
    // earlier version kept it, too big for Android's AsyncStorage to read.
    fs.writeFakeText(
      "file:///documents/saved-offline.3.json",
      JSON.stringify({ version: 1 }),
    );
    void storage.setItem("saved_offline.4", JSON.stringify({ version: 1 }));
    jest.spyOn(storage, "getItem").mockRejectedValue(new Error("Row too big"));
    lib.setSavedLibraryUser(1);
    await settle();

    expect(fs.fakeFolderExists(`${CARD.uri}/saved-offline.2`)).toBe(false);
    expect(fs.fakeFileExists(`${CARD.uri}/saved-offline.3/91.flac`)).toBe(true);
    expect(fs.fakeFileExists(`${CARD.uri}/saved-offline.4/95.flac`)).toBe(true);
    expect(
      fs.fakeFileExists(
        `${CARD.uri}/saved-offline-incoming/saved-offline-71.flac`,
      ),
    ).toBe(true);
  });
});

describe("at launch", () => {
  it("saves again a file that has gone, keeps one that's there, and deletes files it doesn't know", async () => {
    const file = (name: string, bytes: number | null) => ({
      streamPath: `/library/stream/12/${name}`,
      name: `${name}.flac`,
      expectedBytes: 1_000,
      bytes,
      failed: false,
    });
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: [track("71"), track("72")],
          },
        ],
        files: { "71": file("71", 1_000), "72": file("72", 1_000) },
      },
      files: { "72.flac": 1_000, "99.flac": 500 },
    });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.flac");
    expect(lib.savedFilePath("71")).toBeNull();
    expect(fs.downloads.map((download) => download.destination)).toEqual([
      `${DIRECTORY}/71.flac`,
    ]);
    expect(fs.fakeFileExists(`${DIRECTORY}/99.flac`)).toBe(false);
  });

  it("on Android, saves an ALAC original again as Aurral's FLAC copy and deletes it", async () => {
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: [track("71", { quality: "ALAC", streamFormat: "m4a" })],
          },
        ],
        files: {
          "71": {
            streamPath: "/library/stream/12/71",
            name: "71.m4a",
            expectedBytes: 1_000,
            bytes: 1_000,
            failed: false,
          },
        },
      },
      files: { "71.m4a": 1_000 },
    });
    lib.setSavedLibraryUser(1);
    await settle();

    if (IS_ANDROID) {
      expect(lib.savedFilePath("71")).toBeNull();
      expect(fs.fakeFileExists(`${DIRECTORY}/71.m4a`)).toBe(false);
      expect(fs.downloads[0]).toMatchObject({
        url: `${SERVER}/api/library/stream/12/71?format=flac&token=token-1`,
        destination: `${DIRECTORY}/71.flac`,
      });
    } else {
      expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.m4a");
      expect(fs.downloads).toHaveLength(0);
    }
  });

  // Android's DownloadManager carries on after Pocket is swiped away or stopped.
  (IS_ANDROID ? it : it.skip)(
    "on Android, takes back what DownloadManager carried on with while Pocket was stopped",
    async () => {
      start();
      lib.setSavedLibraryUser(1);
      lib.saveAlbum({ ref: "12", route, tracks: [track("71"), track("72")] });
      await settle();
      const [first, second] = fs.downloads;
      const record = JSON.parse(savedRecord()!);

      start({ record });
      first.finish(1_000);
      lib.setSavedLibraryUser(1);
      await settle();

      expect(fs.downloads).toHaveLength(0);
      expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
      second.finish(1_000);
      await settle();
      expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.flac");
    },
  );

  const waitingAlbum = (ids: string[]) => ({
    version: 1,
    items: [
      {
        kind: "album",
        id: "12",
        userId: 1,
        savedAt: 1,
        route,
        tracks: ids.map((id) => track(id)),
      },
    ],
    files: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          streamPath: `/library/stream/12/${id}`,
          name: `${id}.flac`,
          expectedBytes: 1_000,
          bytes: null,
          failed: false,
        },
      ]),
    ),
  });

  (IS_ANDROID ? it : it.skip)(
    "on Android, keeps a whole file from the last run, asks again for one asked with an old token or that failed, and drops one no save wants",
    async () => {
      start({ record: waitingAlbum(["71", "72", "73"]) });
      const earlier = { key: "an old token" };
      systemDownloads.leftover(`${DIRECTORY}/71.flac`, "successful", {
        ...earlier,
        bytes: 1_000,
      });
      systemDownloads.leftover(`${DIRECTORY}/72.flac`, "running", earlier);
      systemDownloads.leftover(`${DIRECTORY}/73.flac`, "failed", earlier);
      systemDownloads.leftover(`${DIRECTORY}/99.flac`, "running", earlier);
      lib.setSavedLibraryUser(1);
      await settle();

      expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
      expect(fs.downloads.map((download) => download.destination)).toEqual([
        `${DIRECTORY}/72.flac`,
        `${DIRECTORY}/73.flac`,
      ]);
      const left = await systemDownloads.listAsync();
      expect(left.map((download) => download.key)).not.toContain(earlier.key);
    },
  );

  (IS_ANDROID ? it : it.skip)(
    "on Android, removing a save stops what the last run left with DownloadManager for it",
    async () => {
      // Offline, so nothing takes the download back first.
      start({ record: waitingAlbum(["71"]), offline: true });
      systemDownloads.leftover(`${DIRECTORY}/71.flac`, "paused");
      lib.setSavedLibraryUser(1);
      await settle();

      await lib.removeSaved("album", "12");
      await settle();

      expect(await systemDownloads.listAsync()).toEqual([]);
    },
  );

  (IS_ANDROID ? it : it.skip)(
    "on Android, signing out stops what the last run left with DownloadManager",
    async () => {
      start({ record: waitingAlbum(["71"]) });
      systemDownloads.leftover(`${DIRECTORY}/71.flac`, "running");
      lib.setSavedLibraryUser(null);
      await settle();

      expect(await systemDownloads.listAsync()).toEqual([]);
    },
  );
});

describe("the record of what's saved", () => {
  const file = (name: string) => ({
    streamPath: `/library/stream/12/${name}`,
    name: `${name}.flac`,
    expectedBytes: 1_000,
    bytes: 1_000,
    failed: false,
  });
  const record = {
    version: 1,
    items: [
      {
        kind: "album",
        id: "12",
        userId: 1,
        savedAt: 1,
        route,
        tracks: [track("71"), track("72")],
      },
    ],
    files: { "71": file("71"), "72": file("72") },
  };
  const onPhone = { "71.flac": 1_000, "72.flac": 1_000 };

  function reader(): { readAsync: jest.Mock } {
    return require("@/modules/async-storage-reader").default;
  }

  function expectAlbumSaved() {
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
    expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.flac");
  }

  it("moves a record an earlier version kept in AsyncStorage into its file, saves and all", async () => {
    start({ files: onPhone });
    await storage.setItem("saved_offline", JSON.stringify(record));
    lib.setSavedLibraryUser(1);
    await settle();

    expectAlbumSaved();
    expect(JSON.parse(savedRecord()!).items).toEqual([
      expect.objectContaining({ kind: "album", id: "12" }),
    ]);
    expect(await storage.getItem("saved_offline")).toBeNull();
  });

  it("reads a record too big for Android's AsyncStorage to read back", async () => {
    start({ files: onPhone });
    await storage.setItem("saved_offline", JSON.stringify(record));
    jest
      .spyOn(storage, "getItem")
      .mockRejectedValue(new Error("Row too big to fit into CursorWindow"));
    reader().readAsync.mockResolvedValue(JSON.stringify(record));
    lib.setSavedLibraryUser(1);
    await settle();

    expect(reader().readAsync).toHaveBeenCalledWith("saved_offline");
    expectAlbumSaved();
    expect(savedRecord()).not.toBeNull();
    expect(await storage.getAllKeys()).not.toContain("saved_offline");
  });

  it("leaves the saves and their files alone while the record can't be read", async () => {
    start({ files: onPhone });
    await storage.setItem("saved_offline", JSON.stringify(record));
    jest.spyOn(storage, "getItem").mockRejectedValue(new Error("Row too big"));
    reader().readAsync.mockRejectedValue(new Error("disk I/O error"));
    lib.setSavedLibraryUser(1);
    await settle();

    const { result } = await renderHook(() => lib.useSavedItems());
    expect(result.current).toEqual([]);
    expect(lib.savedFilePath("71")).toBeNull();
    // A new save would have no record to go in.
    lib.saveAlbum({ ref: "13", route, tracks: [track("81")] });
    await settle();
    expect(fs.downloads).toEqual([]);
    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(true);
    expect(fs.fakeFileExists(`${DIRECTORY}/72.flac`)).toBe(true);
    expect(savedRecord()).toBeNull();
    expect(await storage.getAllKeys()).toContain("saved_offline");
  });

  it("reads the copy a write left whole as it replaced the record", async () => {
    start({ files: onPhone });
    fs.writeFakeText(`${RECORD}.next`, JSON.stringify(record));
    lib.setSavedLibraryUser(1);
    await settle();

    expectAlbumSaved();
  });

  it("keeps the record a write stopped short of replacing", async () => {
    start({ record, files: onPhone });
    fs.writeFakeText(`${RECORD}.next`, JSON.stringify(record).slice(0, 40));
    lib.setSavedLibraryUser(1);
    await settle();

    expectAlbumSaved();
    // The launch writes the record again, through a new copy.
    expect(fs.fakeFileText(`${RECORD}.next`)).toBeNull();
    expect(JSON.parse(savedRecord()!).items).toHaveLength(1);
  });
});

describe("a save from before Aurral 3.0", () => {
  it("plays its files from the phone, saves a lost one from the renamed route, and writes the record in the new form", async () => {
    const oldPath = (id: string) => `/library/canonical-stream/12/${id}`;
    const file = (id: string) => ({
      streamPath: oldPath(id),
      name: `${id}.flac`,
      expectedBytes: 1_000,
      bytes: 1_000,
      failed: false,
    });
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route: {
              title: "Kid A",
              artistName: "Radiohead",
              artistMbid: "artist-mb",
              albumMbid: "album-mb",
              coverUrl: "",
              lidarrAlbumId: "",
              canonicalAlbumId: "12",
              artistId: "",
            },
            tracks: ["71", "72"].map((id) =>
              track(id, { streamPath: oldPath(id) }),
            ),
          },
          {
            kind: "song",
            id: "73",
            userId: 1,
            savedAt: 2,
            track: { id: "73", title: "Track 73", streamPath: oldPath("73") },
          },
        ],
        files: { "71": file("71"), "72": file("72"), "73": file("73") },
      },
      files: { "71.flac": 1_000, "73.flac": 1_000 },
    });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
    expect(fs.downloads.map((download) => download.url)).toEqual([
      `${SERVER}/api/library/stream/12/72?token=token-1`,
    ]);
    const record = savedRecord()!;
    expect(record).not.toContain("canonical-stream");
    expect(JSON.parse(record).items[0].route).toEqual(route);
  });
});

describe("loudness", () => {
  function serveLoudness(lufs: string) {
    const { fetch } = require("expo/fetch");
    fetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => lufs },
    });
  }

  it("keeps Aurral's measurement with a saved file, so it's levelled offline after a restart", async () => {
    start();
    serveLoudness("-9.5");
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();
    expect(lib.savedLoudness("71")).toBe(-9.5);

    const record = JSON.parse(savedRecord()!);
    start({ record, files: { "71.flac": 1_000 }, offline: true });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(lib.savedLoudness("71")).toBe(-9.5);
  });

  it("gives a file saved without a measurement the one the player hears", async () => {
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: [track("71")],
          },
        ],
        files: {
          "71": {
            streamPath: "/library/stream/12/71",
            name: "71.flac",
            expectedBytes: 1_000,
            bytes: 1_000,
            failed: false,
          },
        },
      },
      files: { "71.flac": 1_000 },
    });
    serveLoudness("-7");
    lib.setSavedLibraryUser(1);
    await settle();

    require("@/lib/player/loudness").askLoudness(["/library/stream/12/71"]);
    await settle();

    expect(lib.savedLoudness("71")).toBe(-7);
    const record = JSON.parse(savedRecord()!);
    expect(record.files["71"].loudness).toBe(-7);
  });

  it("measures a file Aurral replaced again, though the player heard the old one", async () => {
    start();
    serveLoudness("-9.5");
    lib.setSavedLibraryUser(1);
    require("@/lib/player/loudness").askLoudness(["/library/stream/12/71"]);
    await saveAndFinish("12", [track("71", { bitrateKbps: 900 })]);
    expect(lib.savedLoudness("71")).toBe(-9.5);

    serveLoudness("-6");
    const { albumFiles } = require("@/lib/offline/saved-versions");
    await lib.followServerFiles(
      albumFiles([track("71", { bitrateKbps: 2_100 })]),
    );
    await finishAll();

    expect(lib.savedLoudness("71")).toBe(-6);
  });
});

/** Lets every file waiting to save finish, one at a time. */
async function finishAll() {
  await settle();
  while (fs.downloads.some((download) => !download.cancelled)) {
    const pending = fs.downloads.splice(0);
    pending.forEach((download) => download.finish(1_000));
    await settle();
  }
}

describe("Favorites", () => {
  /** A favorite song as the queue keeps it. */
  function favoriteSong(
    id: string,
  ): Omit<PlayerTrack, "url" | "duration"> & { streamPath: string } {
    return {
      id,
      title: `Track ${id}`,
      artist: "Radiohead",
      album: "Kid A",
      artwork: null,
      streamPath: `/library/stream/12/${id}`,
      coverPath: null,
      trackMbid: null,
      artistMbid: null,
      albumMbid: null,
      favorite: { kind: "song", key: `recording:${id}` },
      audioFormat: "FLAC",
    };
  }

  /** A favorite song with the Favorites row it came from. */
  const favorite = (id: string) => ({
    track: favoriteSong(id),
    row: track(id),
  });

  const saved = (id: string, extension = "flac") =>
    fs.fakeFileExists(`${DIRECTORY}/${id}.${extension}`);

  it("saves favorite songs, lets go of one two reads leave out, and keeps one saved by hand too", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await lib.setFavoritesSave("songs");
    await lib.applyFavorites({
      songs: [favorite("71"), favorite("72")],
      albums: [],
    });
    await finishAll();
    expect(saved("71")).toBe(true);
    expect(saved("72")).toBe(true);
    // Its song menu can't remove it while Favorites keeps it.
    const { result } = await renderHook(() => lib.useTrackSaves());
    expect(result.current("71")).toEqual({ kind: "held", by: "Favorites" });

    await act(async () => {
      lib.saveSong({
        ...favoriteSong("72"),
        duration: 0,
        url: "https://music.example/stream",
      });
      await settle();
    });
    // One read can miss a favorite as its pages shift, so it takes two.
    await lib.applyFavorites({ songs: [], albums: [] });
    await settle();
    expect(saved("71")).toBe(true);
    await lib.applyFavorites({ songs: [], albums: [] });
    await settle();

    expect(saved("71")).toBe(false);
    expect(lib.savedFilePath("72")).not.toBeNull();
    expect(result.current("72")).toEqual({ kind: "own", state: "saved" });
  });

  it("keeps favorite albums only with Songs and Albums, and turning it off removes only what Favorites alone kept", async () => {
    start();
    lib.setSavedLibraryUser(1);
    // Saved by hand before it was a favorite.
    await saveAndFinish("13", [track("74")]);
    await lib.setFavoritesSave("songs-and-albums");
    await lib.applyFavorites({
      songs: [favorite("71")],
      albums: [
        { ref: "12", route, tracks: [track("72"), track("73")] },
        { ref: "13", route, tracks: [track("74")] },
        // Its tracks couldn't be read, so it waits for the next read.
        { ref: "14", route, tracks: null },
      ],
    });
    await finishAll();
    expect(["71", "72", "73", "74"].map((id) => saved(id))).toEqual([
      true,
      true,
      true,
      true,
    ]);

    await lib.setFavoritesSave("songs");
    await settle();
    expect(saved("71")).toBe(true);
    expect(saved("72")).toBe(false);
    expect(saved("73")).toBe(false);
    expect(saved("74")).toBe(true);

    await lib.setFavoritesSave(null);
    await settle();
    expect(saved("71")).toBe(false);
    expect(saved("74")).toBe(true);
    const { result } = await renderHook(() => lib.useSavedItems());
    expect(result.current.map((save) => save.item.id)).toEqual(["13"]);
  });

  it("remembers what each account's Favorites saves across a restart", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await lib.setFavoritesSave("songs-and-albums");
    await settle();
    const record = JSON.parse(savedRecord()!);

    start({ record });
    lib.setSavedLibraryUser(2);
    await settle();
    const { result } = await renderHook(() => lib.useFavoritesSave());
    expect(result.current).toBeNull();

    await act(async () => {
      lib.setSavedLibraryUser(1);
      await settle();
    });
    expect(result.current).toBe("songs-and-albums");
  });
});

describe("a playlist saved with Keep Updated", () => {
  const playlist = { id: "pl-1", name: "Road Trip" } as SharedPlaylist;
  const job = (id: string, status: FlowJob["status"] = "done") =>
    ({ id, status, streamFormat: "flac" }) as FlowJob;
  const saved = (id: string) => fs.fakeFileExists(`${DIRECTORY}/${id}.flac`);

  it("saves tracks the playlist finishes and lets go of ones it drops, keeping a saved one the server works on again", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.savePlaylist(
      { playlist, jobs: [job("a"), job("b")] },
      { keepUpdated: true },
    );
    await finishAll();

    await lib.refreshSavedPlaylist({
      id: "pl-1",
      jobs: [job("a", "downloading"), job("c"), job("d", "pending")],
    });
    await finishAll();

    expect(saved("a")).toBe(true);
    expect(saved("b")).toBe(false);
    expect(saved("c")).toBe(true);
    expect(saved("d")).toBe(false);
  });

  it("leaves a playlist saved without it as it was saved", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.savePlaylist({ playlist, jobs: [job("a"), job("b")] });
    await finishAll();

    await lib.refreshSavedPlaylist({ id: "pl-1", jobs: [job("c")] });
    await finishAll();

    expect([saved("a"), saved("b"), saved("c")]).toEqual([true, true, false]);
  });
});

describe("the Offline Saves quality", () => {
  const flac = (id: string) => track(id, { bitrateKbps: 900 });
  const copy = (id: string) => `${DIRECTORY}/${id}_aac-192.aac`;
  const copyUrl = (id: string) =>
    `${SERVER}/api/library/stream/12/${id}?format=aac&maxBitRate=192&token=token-1`;

  function saveAt(format: "aac" | null, kbps = 192) {
    const settings = require("@/lib/player/playback-settings");
    const { transcoding } = settings.getPlaybackSettings();
    settings.setPlaybackSettings({
      transcoding: {
        ...transcoding,
        offline: { format, kbps, losslessOnly: false },
      },
    });
  }

  /** Saves the album at the original quality, then turns on AAC 192. */
  async function savedThenAac(ids: string[]) {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", ids.map(flac));
    saveAt("aac");
    await settle();
  }

  it("saves Aurral's conversion, which plays from the phone as its own format", async () => {
    start();
    lib.setSavedLibraryUser(1);
    saveAt("aac");
    lib.saveAlbum({ ref: "12", route, tracks: [flac("71")] });
    await settle();

    expect(fs.downloads[0]).toMatchObject({
      url: copyUrl("71"),
      destination: copy("71"),
    });
    fs.downloads[0].finish(200);
    await settle();
    expect(lib.savedFilePath("71")).toBe(
      "/documents/saved-offline/71_aac-192.aac",
    );
    expect(lib.savedTranscode("71")).toEqual({ format: "aac", kbps: 192 });
  });

  it("never saves the original when Aurral can't convert the song", async () => {
    jest.useFakeTimers();
    const flush = async () => {
      for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(0);
    };
    start();
    lib.setSavedLibraryUser(1);
    saveAt("aac");
    lib.saveAlbum({ ref: "12", route, tracks: [flac("71")] });
    await flush();

    for (let round = 0; round < 3; round++) {
      fs.downloads.at(-1)?.fail("HTTP 500");
      await flush();
      await jest.advanceTimersByTimeAsync(2_100);
      await flush();
    }

    expect(fs.downloads.map((download) => download.url)).toEqual([
      copyUrl("71"),
      copyUrl("71"),
      copyUrl("71"),
    ]);
    expect((await lib.savedStatuses())[0]).toMatchObject({
      state: "incomplete",
      failed: 1,
    });
  });

  it("leaves songs already saved as they are until they're saved again", async () => {
    await savedThenAac(["71", "72"]);

    expect(fs.downloads.filter((download) => !download.cancelled)).toEqual([]);
    expect(await lib.countSavedAtOtherQuality()).toBe(2);
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
  });

  it("saves them again, each playing from its old copy until the new one is whole", async () => {
    await savedThenAac(["71"]);
    const changed: string[][] = [];
    lib.onSavedFilesChange((ids) => changed.push(ids));

    await lib.saveAgainAtCurrentQuality();
    await settle();
    const resave = fs.downloads.at(-1)!;
    expect(resave).toMatchObject({
      url: copyUrl("71"),
      destination: copy("71"),
    });
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");

    resave.finish(200);
    await settle();
    expect(lib.savedFilePath("71")).toBe(
      "/documents/saved-offline/71_aac-192.aac",
    );
    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
    expect(changed).toEqual([["71"]]);
    expect(await lib.countSavedAtOtherQuality()).toBe(0);
  });

  it("keeps the playing song's old copy until the player moves on", async () => {
    await savedThenAac(["71"]);
    lib.setPlayingTrack("71");

    await lib.saveAgainAtCurrentQuality();
    await settle();
    fs.downloads.at(-1)!.finish(200);
    await settle();

    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(true);
    expect(lib.isSavedFilePath("71", "/documents/saved-offline/71.flac")).toBe(
      true,
    );
    expect(
      lib.savedCopyQuality("71", "/documents/saved-offline/71.flac"),
    ).toEqual({ audioFormat: "FLAC", bitrateKbps: 900 });
    const changed: string[][] = [];
    lib.onSavedFilesChange((ids) => changed.push(ids));

    lib.setPlayingTrack("72");

    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
    // The player's entry for 71 still names the old copy.
    expect(changed).toEqual([["71"]]);
  });

  it("keeps the old copy when a song can't be saved again", async () => {
    await savedThenAac(["71"]);

    await lib.saveAgainAtCurrentQuality();
    await settle();
    fs.downloads.at(-1)!.fail("HTTP 404");
    await settle();

    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
    expect((await lib.savedStatuses())[0].state).toBe("saved");
    // Tried once, not again on its own.
    expect(fs.downloads).toHaveLength(1);
  });

  it("starts a song still saving over at a new quality, and stops saving songs again", async () => {
    await savedThenAac(["71"]);
    await lib.saveAgainAtCurrentQuality();
    lib.saveAlbum({ ref: "13", route, tracks: [flac("81")] });
    await settle();
    expect(fs.downloads.map((download) => download.url).sort()).toEqual([
      copyUrl("71"),
      `${SERVER}/api/library/stream/12/81?format=aac&maxBitRate=192&token=token-1`,
    ]);

    saveAt(null);
    await settle();

    const going = fs.downloads.filter((download) => !download.cancelled);
    expect(going.map((download) => download.url)).toEqual([
      `${SERVER}/api/library/stream/12/81?token=token-1`,
    ]);
    going[0].finish(1_000);
    await settle();
    expect(fs.downloads.filter((download) => !download.cancelled)).toHaveLength(
      1,
    );
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
  });

  it("keeps saving songs again through a bitrate change that still keeps the original", async () => {
    start();
    lib.setSavedLibraryUser(1);
    saveAt("aac");
    await saveAndFinish("12", [flac("71")]);
    saveAt(null);
    await lib.saveAgainAtCurrentQuality();
    await settle();
    const resave = fs.downloads.at(-1)!;
    expect(resave.url).toBe(`${SERVER}/api/library/stream/12/71?token=token-1`);

    saveAt(null, 256);
    await settle();

    expect(resave.cancelled).toBe(false);
    resave.finish(1_000);
    await settle();
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
  });

  (IS_ANDROID ? it : it.skip)(
    "on Android, takes back from the last run only a download at the quality saves keep now",
    async () => {
      const waiting = (id: string) => ({
        streamPath: `/library/stream/12/${id}`,
        name: `${id}.flac`,
        expectedBytes: 1_000,
        bytes: null,
        failed: false,
      });
      start({
        record: {
          version: 1,
          items: [
            {
              kind: "album",
              id: "12",
              userId: 1,
              savedAt: 1,
              route,
              tracks: [flac("71"), flac("72")],
            },
          ],
          files: { "71": waiting("71"), "72": waiting("72") },
        },
      });
      await storage.setItem(
        "playback_settings",
        JSON.stringify({
          transcoding: {
            offline: { format: "aac", kbps: 192, losslessOnly: false },
          },
        }),
      );
      systemDownloads.leftover(`${DIRECTORY}/71.flac`, "successful", {
        bytes: 1_000,
      });
      systemDownloads.leftover(copy("72"), "successful", { bytes: 200 });
      lib.setSavedLibraryUser(1);
      await settle();

      expect(lib.savedFilePath("72")).toBe(
        "/documents/saved-offline/72_aac-192.aac",
      );
      expect(lib.savedFilePath("71")).toBeNull();
      expect(fs.downloads.map((download) => download.destination)).toEqual([
        copy("71"),
      ]);
    },
  );

  it("finds a save from before songs kept their source at the quality it has", async () => {
    start({
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: [flac("71")],
          },
        ],
        files: {
          "71": {
            streamPath: "/library/stream/12/71",
            name: "71.flac",
            expectedBytes: 1_000,
            bytes: 1_000,
            failed: false,
          },
        },
      },
      files: { "71.flac": 1_000 },
    });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(await lib.countSavedAtOtherQuality()).toBe(0);
    saveAt("aac");
    expect(await lib.countSavedAtOtherQuality()).toBe(1);
  });
});

describe("a song whose file Aurral replaced", () => {
  const mp3: Partial<Track> = {
    quality: "MPEG 1 Layer 3",
    streamFormat: "mp3",
    bitrateKbps: 320,
  };
  const flacFile: Partial<Track> = { bitrateKbps: 900, size: 30_000 };
  const aacCopy = (kbps: number) => `${DIRECTORY}/71_r1_aac-${kbps}.aac`;

  /** Lossless files are saved as AAC, and lossy ones as they are. */
  function saveLosslessAsAac(kbps = 192) {
    const settings = require("@/lib/player/playback-settings");
    const { transcoding } = settings.getPlaybackSettings();
    settings.setPlaybackSettings({
      transcoding: {
        ...transcoding,
        offline: { format: "aac", kbps, losslessOnly: true },
      },
    });
  }

  /** Favorites saves 71 as an MP3, as it reads the song. */
  async function savedMp3Favorite() {
    start();
    lib.setSavedLibraryUser(1);
    saveLosslessAsAac();
    const { libraryTrackFields } = require("@/lib/player/track-item");
    const { toSavedTrack } = require("@/lib/player/saved-queue");
    const row = track("71", mp3);
    const fields = libraryTrackFields(row, {
      albumTitle: "Kid A",
      artistName: "Radiohead",
      coverPath: null,
      artworkUrl: null,
      albumMbid: null,
      artistMbid: null,
    });
    await lib.setFavoritesSave("songs");
    await lib.applyFavorites({
      songs: [{ track: toSavedTrack(fields), row }],
      albums: [],
    });
    await finishAll();
  }

  /** A fresh read that lists `tracks` as Aurral has them now. */
  async function read(...tracks: Track[]) {
    const { albumFiles } = require("@/lib/offline/saved-versions");
    await lib.followServerFiles(albumFiles(tracks));
    await settle();
  }

  it("saves it again from the new file, playing the old copy as itself until the new one is whole", async () => {
    await savedMp3Favorite();
    const old = "/documents/saved-offline/71.mp3";
    expect(lib.savedFilePath("71")).toBe(old);

    await read(track("71", flacFile));

    const resave = fs.downloads.at(-1)!;
    expect(resave).toMatchObject({
      url: `${SERVER}/api/library/stream/12/71?format=aac&maxBitRate=192&token=token-1`,
      destination: aacCopy(192),
    });
    expect(lib.savedFilePath("71")).toBe(old);
    expect(lib.savedCopyQuality("71", old)).toEqual({
      audioFormat: "MP3",
      bitrateKbps: 320,
    });

    resave.finish(200);
    await settle();
    const copy = "/documents/saved-offline/71_r1_aac-192.aac";
    expect(lib.savedFilePath("71")).toBe(copy);
    expect(lib.savedCopyQuality("71", copy)).toEqual({
      audioFormat: "AAC",
      bitrateKbps: 192,
    });
    expect(fs.fakeFileExists(`${DIRECTORY}/71.mp3`)).toBe(false);
  });

  it("tries again at the next read when the new file can't be saved", async () => {
    await savedMp3Favorite();
    await read(track("71", flacFile));
    fs.downloads.at(-1)!.fail("HTTP 404");
    await settle();
    const old = "/documents/saved-offline/71.mp3";
    expect(lib.savedFilePath("71")).toBe(old);
    expect(lib.savedCopyQuality("71", old)).toEqual({
      audioFormat: "MP3",
      bitrateKbps: 320,
    });
    const tried = fs.downloads.length;

    await read(track("71", flacFile));

    expect(fs.downloads).toHaveLength(tried + 1);
    expect(fs.downloads.at(-1)!.destination).toBe(aacCopy(192));
  });

  it.each([
    {
      case: "a tag edit, which changes only its size",
      row: track("71", { ...mp3, size: 1_200 }),
    },
    {
      case: "the song's file on another album",
      row: track("71", { ...flacFile, streamPath: "/library/stream/13/71" }),
    },
  ])("saves nothing again for $case", async ({ row }) => {
    await savedMp3Favorite();

    await read(row);

    expect(fs.downloads).toHaveLength(0);
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.mp3");
  });

  it("keeps the playing song's old copy beside a new one at the same quality, until the player moves on", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71", { bitrateKbps: 900 })]);
    lib.setPlayingTrack("71");

    await read(track("71", { bitrateKbps: 2_100, size: 60_000 }));
    const resave = fs.downloads.at(-1)!;
    expect(resave.destination).toBe(`${DIRECTORY}/71_r1.flac`);
    resave.finish(60_000);
    await settle();

    const old = "/documents/saved-offline/71.flac";
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71_r1.flac");
    expect(lib.savedCopyQuality("71", old)).toEqual({
      audioFormat: "FLAC",
      bitrateKbps: 900,
    });
    lib.setPlayingTrack("72");
    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
  });

  it("starts a song still saving over from the new file", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71", mp3)] });
    await settle();
    const first = fs.downloads[0];
    expect(first.destination).toBe(`${DIRECTORY}/71.mp3`);

    await read(track("71", flacFile));

    expect(first.cancelled).toBe(true);
    const again = fs.downloads.at(-1)!;
    expect(again.destination).toBe(`${DIRECTORY}/71_r1.flac`);
    again.finish(30_000);
    await settle();
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71_r1.flac");
  });

  it("still saves it again after a restart", async () => {
    await savedMp3Favorite();
    await read(track("71", flacFile));
    const record = savedRecord();
    // No download outlives the run, so only the record says what's left.
    require("@/test-support/system-downloads").resetFakeSystemDownloads();

    start({ record: JSON.parse(record!), files: { "71.mp3": 1_000 } });
    await storage.setItem(
      "playback_settings",
      JSON.stringify({
        transcoding: {
          offline: { format: "aac", kbps: 192, losslessOnly: true },
        },
      }),
    );
    lib.setSavedLibraryUser(1);
    await settle();

    expect(fs.downloads.map((download) => download.destination)).toEqual([
      aacCopy(192),
    ]);
    expect(
      lib.savedCopyQuality("71", "/documents/saved-offline/71.mp3"),
    ).toEqual({ audioFormat: "MP3", bitrateKbps: 320 });
  });

  it("saves it again at a quality chosen meanwhile, without asking about it", async () => {
    await savedMp3Favorite();
    await read(track("71", flacFile));

    saveLosslessAsAac(256);
    await settle();

    expect(await lib.countSavedAtOtherQuality()).toBe(0);
    expect(
      fs.downloads
        .filter((download) => !download.cancelled)
        .map((download) => download.destination),
    ).toEqual([aacCopy(256)]);
  });
});

describe("forgetting everything", () => {
  it("deletes every account's files and the record", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    lib.setSavedLibraryUser(2);
    await saveAndFinish("13", [track("74")]);

    await lib.forgetSavedLibrary();

    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
    expect(fs.fakeFileExists(`${DIRECTORY}/74.flac`)).toBe(false);
    expect(savedRecord()).toBeNull();
    lib.setSavedLibraryUser(1);
    await settle();
    expect(lib.savedFilePath("71")).toBeNull();
  });
});

describe("lyrics", () => {
  const LYRICS_DIRECTORY = "file:///documents/saved-offline-lyrics";
  const DAY = 24 * 60 * 60 * 1000;
  const lyrics = {
    synced: true,
    lines: [{ start: 1_000, value: "Everything in its right place" }],
  };

  // A failed lookup leaves a retry waiting, which would hold Jest open.
  afterEach(async () => {
    await lib.forgetSavedLibrary();
  });

  function settings(): typeof import("@/lib/player/playback-settings") {
    return require("@/lib/player/playback-settings");
  }

  function askedTitles(): string[] {
    return mockGetLyrics.mock.calls.map(([lookup]) => lookup.title);
  }

  /** Album 12 with these tracks' files on the phone, as an earlier run left it. */
  function savedAlbum(lyricsById: Record<string, unknown>) {
    const ids = Object.keys(lyricsById);
    const files = Object.fromEntries(
      ids.map((id) => [
        id,
        {
          streamPath: `/library/stream/12/${id}`,
          name: `${id}.flac`,
          expectedBytes: 1_000,
          bytes: 1_000,
          failed: false,
          ...(lyricsById[id] ? { lyrics: lyricsById[id] } : {}),
        },
      ]),
    );
    return {
      record: {
        version: 1,
        items: [
          {
            kind: "album",
            id: "12",
            userId: 1,
            savedAt: 1,
            route,
            tracks: ids.map((id) => track(id)),
          },
        ],
        files,
      },
      files: Object.fromEntries(ids.map((id) => [`${id}.flac`, 1_000])),
    };
  }

  it("keeps a saved song's lyrics beside its file, and shows them with no connection after a restart", async () => {
    start();
    mockGetLyrics.mockResolvedValue(lyrics);
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    // Asked once the song itself is on the phone.
    expect(mockGetLyrics).not.toHaveBeenCalled();

    fs.downloads[0].finish(1_000);
    await settle();
    // What the player asks for the song when it plays.
    expect(mockGetLyrics).toHaveBeenCalledWith({
      artist: "Radiohead",
      title: "Track 71",
      album: "Kid A",
      libraryAlbumId: "12",
      libraryTrackId: "71",
    });

    const record = JSON.parse(savedRecord()!);
    const text = fs.fakeFileText(`${LYRICS_DIRECTORY}/71.json`)!;
    mockGetLyrics.mockClear();
    start({ record, files: { "71.flac": 1_000 }, offline: true });
    fs.writeFakeText(`${LYRICS_DIRECTORY}/71.json`, text);
    lib.setSavedLibraryUser(1);
    await settle();

    expect(await lib.savedLyrics("71")).toEqual(lyrics);
    expect(mockGetLyrics).not.toHaveBeenCalled();
  });

  it("asks at launch for songs saved without lyrics, and again for ones Aurral had none for, waiting longer each time", async () => {
    const now = Date.now();
    const none = (missesInARow: number, daysAgo: number) => ({
      found: false,
      checkedAt: now - daysAgo * DAY,
      missesInARow,
    });
    start(
      savedAlbum({
        // Saved before Pocket kept lyrics.
        "71": null,
        // Once with none, as when LRCLIB was down: a day.
        "72": none(1, 2),
        "73": none(1, 0.5),
        // Three times in a row: a month.
        "74": none(3, 8),
        "75": none(3, 31),
      }),
    );
    lib.setSavedLibraryUser(1);
    await settle();

    expect(askedTitles().sort()).toEqual(["Track 71", "Track 72", "Track 75"]);
  });

  describe("a saved playlist's songs", () => {
    const job = (id: string, overrides: Partial<FlowJob> = {}) =>
      ({
        id,
        status: "done",
        artistName: "Radiohead",
        trackName: `Track ${id}`,
        albumName: "Kid A",
        streamFormat: "flac",
        ...overrides,
      }) as FlowJob;
    const inLibrary = { libraryAlbumId: 12, libraryTrackId: 71 };
    /** As an earlier version marked a song it asked for by name alone. */
    const missedByName = {
      found: false,
      checkedAt: Date.now(),
      missesInARow: 1,
    };

    /** The playlist with its files on the phone, as an earlier run left it. */
    function savedPlaylist(jobs: FlowJob[], mark: unknown = missedByName) {
      return {
        record: {
          version: 1,
          items: [
            {
              kind: "playlist",
              id: "pl-1",
              userId: 1,
              savedAt: 1,
              playlist: { id: "pl-1", name: "Road Trip" },
              jobs,
            },
          ],
          files: Object.fromEntries(
            jobs.map(({ id }) => [
              id,
              {
                streamPath: `/playlists/stream/${id}`,
                name: `${id}.flac`,
                expectedBytes: 1_000,
                bytes: 1_000,
                failed: false,
                lyrics: mark,
              },
            ]),
          ),
        },
        files: Object.fromEntries(jobs.map(({ id }) => [`${id}.flac`, 1_000])),
      };
    }

    // Aurral opens a song's file only for a lookup with its Library ids.
    beforeEach(() => {
      mockGetLyrics.mockImplementation(async (lookup) =>
        lookup.libraryAlbumId === "12" && lookup.libraryTrackId === "71"
          ? lyrics
          : null,
      );
    });

    it("gets the lyrics in a file that was only asked for by name before", async () => {
      start(savedPlaylist([job("a", inLibrary)]));
      lib.setSavedLibraryUser(1);
      await settle();

      expect(await lib.savedLyrics("a")).toEqual(lyrics);
      expect(mockGetPlaylistJobs).not.toHaveBeenCalled();
    });

    it("reads a playlist saved without its songs' Library ids again, once", async () => {
      mockGetPlaylistJobs.mockResolvedValue([job("a", inLibrary), job("b")]);
      start(savedPlaylist([job("a"), job("b")]));
      lib.setSavedLibraryUser(1);
      await settle();

      expect(await lib.savedLyrics("a")).toEqual(lyrics);
      // The Library doesn't have this one, so LRCLIB is all there is.
      expect(await lib.savedLyrics("b")).toBeNull();
      expect(mockGetLyrics).toHaveBeenCalledTimes(2);
      expect(mockGetPlaylistJobs.mock.calls).toEqual([["pl-1"]]);
    });

    it("doesn't ask at every launch for a song with no lyrics", async () => {
      start(savedPlaylist([job("a")]));
      lib.setSavedLibraryUser(1);
      await settle();
      expect(mockGetLyrics).toHaveBeenCalledTimes(1);

      const record = JSON.parse(savedRecord()!);
      start({ record, files: { "a.flac": 1_000 } });
      lib.setSavedLibraryUser(1);
      await settle();

      expect(mockGetLyrics).toHaveBeenCalledTimes(1);
    });

    it("replaces lyrics found by name with the file's own, showing them until then", async () => {
      const byName = { synced: false, lines: [{ value: "From LRCLIB" }] };
      const jobs = [job("a", inLibrary), job("b")];
      const found = { found: true, checkedAt: Date.now() };
      start({ ...savedPlaylist(jobs, found), offline: true });
      for (const { id } of jobs) {
        fs.writeFakeText(
          `${LYRICS_DIRECTORY}/${id}.json`,
          JSON.stringify(byName),
        );
      }
      lib.setSavedLibraryUser(1);
      await settle();
      expect(await lib.savedLyrics("a")).toEqual(byName);

      const [[onChange]] = network.addNetworkStateListener.mock.calls;
      onChange({ isConnected: true, isInternetReachable: true });
      await settle();

      expect(await lib.savedLyrics("a")).toEqual(lyrics);
      // A miss leaves the copy already on the phone.
      expect(await lib.savedLyrics("b")).toEqual(byName);
    });

    it("asks by name once the playlist is gone from the server", async () => {
      const client = start(savedPlaylist([job("a")]));
      mockGetPlaylistJobs.mockRejectedValue(
        new client.ApiError(404, "Playlist not found"),
      );
      lib.setSavedLibraryUser(1);
      await settle();

      expect(askedTitles()).toEqual(["Track a"]);
    });

    it("doesn't settle for names when the playlist can't be read yet", async () => {
      const client = start(savedPlaylist([job("a")]));
      mockGetPlaylistJobs.mockRejectedValueOnce(
        new client.ApiError(502, "Bad Gateway"),
      );
      mockGetPlaylistJobs.mockResolvedValue([job("a", inLibrary)]);
      lib.setSavedLibraryUser(1);
      await settle();
      expect(mockGetLyrics).not.toHaveBeenCalled();

      lib.resumeSaving();
      await settle();

      expect(await lib.savedLyrics("a")).toEqual(lyrics);
    });
  });

  it("puts a backlog's lyrics in the record together rather than a write a song", async () => {
    start(
      savedAlbum(
        Object.fromEntries(
          ["71", "72", "73", "74", "75", "76", "77", "78"].map((id) => [
            id,
            null,
          ]),
        ),
      ),
    );
    mockGetLyrics.mockResolvedValue(lyrics);
    const write = jest.spyOn(
      require("@/lib/offline/saved-record-store"),
      "writeSavedRecord",
    );
    lib.setSavedLibraryUser(1);
    await settle();

    expect(askedTitles()).toHaveLength(8);
    const lyricsWrites = write.mock.calls.filter(([, text]) =>
      String(text).includes('"lyrics"'),
    );
    // The first lyrics at once, so Settings knows they're there, then the
    // rest together.
    expect(lyricsWrites).toHaveLength(2);
    const record = JSON.parse(savedRecord()!);
    expect(
      Object.values(record.files).every(
        (file: any) => file.lyrics?.found === true,
      ),
    ).toBe(true);
  });

  it("asks for songs already saved when Save Lyrics Offline is turned on, and nothing while it's off", async () => {
    start();
    settings().setPlaybackSettings({ saveLyrics: false });
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();
    expect(mockGetLyrics).not.toHaveBeenCalled();

    mockGetLyrics.mockResolvedValue(lyrics);
    settings().setPlaybackSettings({ saveLyrics: true });
    await settle();

    expect(askedTitles()).toEqual(["Track 71"]);
    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("waits for Wi-Fi with Wi-Fi Only on, as the files do", async () => {
    start({ ...savedAlbum({ "71": null }), metered: true });
    settings().setPlaybackSettings({ wifiOnly: true });
    lib.setSavedLibraryUser(1);
    await settle();
    expect(mockGetLyrics).not.toHaveBeenCalled();

    settings().setPlaybackSettings({ wifiOnly: false });
    await settle();

    expect(askedTitles()).toEqual(["Track 71"]);
  });

  it("doesn't take a lost connection for no lyrics, so the next launch asks again", async () => {
    const client = start();
    mockGetLyrics.mockRejectedValue(
      new client.ApiError(0, "Network request failed"),
    );
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();
    const record = JSON.parse(savedRecord()!);
    expect(record.files["71"].lyrics).toBeUndefined();
    await lib.forgetSavedLibrary();

    mockGetLyrics.mockReset().mockResolvedValue(lyrics);
    start({ record, files: { "71.flac": 1_000 } });
    lib.setSavedLibraryUser(1);
    await settle();

    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("waits after a failed lookup rather than asking song after song", async () => {
    const client = start(
      savedAlbum(
        Object.fromEntries(
          ["71", "72", "73", "74", "75"].map((id) => [id, null]),
        ),
      ),
    );
    // As from a proxy in front of Aurral, which answers every lookup alike.
    mockGetLyrics.mockRejectedValue(new client.ApiError(403, "Forbidden"));
    lib.setSavedLibraryUser(1);
    await settle();

    // The lookups already out, and none after them.
    expect(askedTitles()).toHaveLength(3);

    mockGetLyrics.mockReset().mockResolvedValue(lyrics);
    // Resuming, as when the session comes back, goes on at once.
    lib.resumeSaving();
    await settle();

    expect(askedTitles()).toHaveLength(5);
  });

  it("tries again a minute after a failed lookup", async () => {
    jest.useFakeTimers();
    // settle() waits on setImmediate, which the fake timers hold.
    const flush = async () => {
      for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(0);
    };
    const client = start(savedAlbum({ "71": null }));
    mockGetLyrics.mockRejectedValueOnce(new client.ApiError(500, "Busy"));
    mockGetLyrics.mockResolvedValue(lyrics);
    lib.setSavedLibraryUser(1);
    await flush();
    await jest.advanceTimersByTimeAsync(59_000);
    await flush();
    expect(askedTitles()).toHaveLength(1);

    await jest.advanceTimersByTimeAsync(1_000);
    await flush();

    expect(askedTitles()).toHaveLength(2);
    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("doesn't give up on a song after lookups the connection lost", async () => {
    const client = start(savedAlbum({ "71": null }));
    mockGetLyrics.mockRejectedValue(new client.ApiError(0, "Unreachable"));
    lib.setSavedLibraryUser(1);
    await settle();
    for (let i = 0; i < 3; i++) {
      lib.resumeSaving();
      await settle();
    }
    expect(askedTitles()).toHaveLength(4);

    mockGetLyrics.mockResolvedValue(lyrics);
    lib.resumeSaving();
    await settle();

    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("asks again for a song whose lyrics file can't be read", async () => {
    start(savedAlbum({ "71": { found: true, checkedAt: Date.now() } }));
    fs.writeFakeText(`${LYRICS_DIRECTORY}/71.json`, "{");
    lib.setSavedLibraryUser(1);
    await settle();
    expect(mockGetLyrics).not.toHaveBeenCalled();

    mockGetLyrics.mockResolvedValue(lyrics);
    expect(await lib.savedLyrics("71")).toBeNull();
    await settle();

    expect(askedTitles()).toEqual(["Track 71"]);
    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("keeps a song's lyrics while its missing audio is saved again", async () => {
    const { record } = savedAlbum({
      "71": { found: true, checkedAt: Date.now() },
    });
    // The audio is gone; its lyrics aren't.
    start({ record });
    fs.writeFakeText(`${LYRICS_DIRECTORY}/71.json`, JSON.stringify(lyrics));
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();

    expect(mockGetLyrics).not.toHaveBeenCalled();
    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("replaces a saved song's lyrics with newer ones the player had from Aurral", async () => {
    start(savedAlbum({ "71": { found: true, checkedAt: Date.now() } }));
    fs.writeFakeText(`${LYRICS_DIRECTORY}/71.json`, JSON.stringify(lyrics));
    lib.setSavedLibraryUser(1);
    await settle();
    const synced = {
      synced: true,
      lines: [{ start: 2_000, value: "Kid A" }],
    };

    lib.rememberLyrics("71", synced);
    await settle();

    expect(await lib.savedLyrics("71")).toEqual(synced);
  });

  it("keeps lyrics the player found for a saved song Aurral had none for when it was saved", async () => {
    start(
      savedAlbum({
        "71": { found: false, checkedAt: Date.now(), missesInARow: 1 },
      }),
    );
    lib.setSavedLibraryUser(1);
    await settle();

    lib.rememberLyrics("71", lyrics);
    await settle();

    expect(await lib.savedLyrics("71")).toEqual(lyrics);
  });

  it("deletes every song's lyrics when Save Lyrics Offline is turned off", async () => {
    start();
    mockGetLyrics.mockResolvedValue(lyrics);
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();
    expect(fs.fakeFileExists(`${LYRICS_DIRECTORY}/71.json`)).toBe(true);

    settings().setPlaybackSettings({ saveLyrics: false });
    await settle();

    expect(fs.fakeFileExists(`${LYRICS_DIRECTORY}/71.json`)).toBe(false);
    expect(await lib.savedLyrics("71")).toBeNull();
    const record = JSON.parse(savedRecord()!);
    expect(record.files["71"].lyrics).toBeUndefined();
  });

  it("deletes a song's lyrics with its file when the save is removed", async () => {
    start();
    mockGetLyrics.mockResolvedValue(lyrics);
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);
    await settle();
    expect(fs.fakeFileExists(`${LYRICS_DIRECTORY}/71.json`)).toBe(true);

    await lib.removeSaved("album", "12");

    expect(fs.fakeFileExists(`${LYRICS_DIRECTORY}/71.json`)).toBe(false);
  });
});

describe("another server's account", () => {
  const OTHER_DIRECTORY = "file:///documents/saved-offline.2";

  /** Opens a server's saves for user 1, whose id both servers use. */
  async function openServer(serverId: string) {
    require("@/lib/account-scope").setActiveScope({
      accountId: serverId,
      serverId,
    });
    await lib.followActiveServer();
    await lib.setSavedLibraryUser(1);
    await settle();
  }

  it("keeps each server's copy of the same track id, and finds it on the way back", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71")]);

    await openServer("2");
    expect(lib.hasSaved("album", "12")).toBe(false);
    expect(lib.savedFilePath("71")).toBeNull();
    await saveAndFinish("12", [track("71")]);
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline.2/71.flac");
    await lib.forgetSavedLibrary();
    expect(fs.fakeFileExists(`${OTHER_DIRECTORY}/71.flac`)).toBe(false);

    await openServer("1");
    expect(lib.savedFilePath("71")).toBe("/documents/saved-offline/71.flac");
  });

  it("stops a download at the switch and starts it again on the way back", async () => {
    start();
    lib.setSavedLibraryUser(1);
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    const [left] = fs.downloads.splice(0);

    await openServer("2");
    lib.saveAlbum({ ref: "12", route, tracks: [track("71")] });
    await settle();
    expect(left.cancelled).toBe(true);
    // Its file isn't this server's track of the same id.
    expect(lib.savedFilePath("71")).toBeNull();
    expect(fs.downloads[0].destination).toBe(`${OTHER_DIRECTORY}/71.flac`);

    fs.downloads.splice(0);
    await openServer("1");
    expect(fs.downloads[0].destination).toBe(`${DIRECTORY}/71.flac`);
  });

  it("deletes only the removed user's saves on a server two accounts share", async () => {
    start();
    lib.setSavedLibraryUser(1);
    await saveAndFinish("12", [track("71"), track("72")]);
    await lib.setSavedLibraryUser(2);
    await saveAndFinish("12", [track("72")]);

    await lib.forgetSavesOf(1);

    expect(fs.fakeFileExists(`${DIRECTORY}/71.flac`)).toBe(false);
    expect(lib.savedFilePath("72")).toBe("/documents/saved-offline/72.flac");
  });
});
