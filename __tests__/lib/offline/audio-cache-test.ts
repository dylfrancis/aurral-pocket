import { IS_ANDROID } from "@/constants/platform";
import type * as AudioCache from "@/lib/offline/audio-cache";
import type * as Settings from "@/lib/player/playback-settings";
import type * as FakeFileSystem from "@/test-support/expo-file-system";

jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));
jest.mock("@/lib/api/transcoding", () => ({
  ...jest.requireActual("@/lib/api/transcoding"),
  fetchTranscodedAudio: jest.fn(),
}));

// The cache, the settings, the storage mock and the fake disk all keep module
// state. Each test loads fresh copies, as a cold start would, after seeding
// what a restart finds.
let cache: typeof AudioCache;
let settings: typeof Settings;
let fs: typeof FakeFileSystem;
let storage: {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};
let network: {
  getNetworkStateAsync: jest.Mock;
  addNetworkStateListener: jest.Mock;
};

const SERVER = "https://music.example";
const DIRECTORY = "file:///caches/prefetch";
const MB = 1_000_000;

function start({
  record,
  files = {},
  metered = false,
}: {
  record?: unknown;
  files?: Record<string, number>;
  metered?: boolean;
} = {}) {
  jest.resetModules();
  storage = require("@react-native-async-storage/async-storage");
  network = require("expo-network");
  fs = require("@/test-support/expo-file-system");
  const client = require("@/lib/api/client");

  client.setBaseUrl(SERVER);
  client.setAuthToken("token-1");
  client.setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
  if (record) void storage.setItem("audio_cache", JSON.stringify(record));
  for (const [name, bytes] of Object.entries(files)) {
    fs.writeFakeFile(`${DIRECTORY}/${name}`, bytes);
  }
  network.getNetworkStateAsync.mockResolvedValue({
    isConnected: true,
    isInternetReachable: true,
    isMetered: metered,
  });

  settings = require("@/lib/player/playback-settings");
  cache = require("@/lib/offline/audio-cache");
  return client;
}

/** Lets storage reads, writes and download hand-offs land. */
async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function track(id: string): AudioCache.PrefetchTrack {
  return {
    id,
    streamPath: `/library/canonical-stream/12/${id}`,
    audioFormat: "FLAC",
  };
}

/** The player wants these tracks up next, while `playing` plays. */
async function want(
  ids: string[],
  {
    playing = null,
    paused = false,
  }: { playing?: string | null; paused?: boolean } = {},
) {
  cache.setPrefetchWindow(ids.map(track), playing, !paused);
  await settle();
}

/** Finish each fetch as it starts, at `bytes` each, until none is left. */
async function finishAll(bytes: number) {
  while (fs.downloads.some((download) => !download.cancelled)) {
    fs.downloads.splice(0).forEach((download) => download.finish(bytes));
    await settle();
  }
}

function onDisk(): string[] {
  return ["1", "2", "3", "4"].filter((id) => cache.cachedFilePath(id));
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("fetching ahead", () => {
  it("publishes a complete transcode only for its requested quality and replaces it with an original when needed", async () => {
    start();
    const fetchTranscodedAudio = jest.mocked(
      require("@/lib/api/transcoding").fetchTranscodedAudio,
    );
    const request = { format: "aac", kbps: 128 } as const;
    const streamPath = "/library/stream/12/1";
    fetchTranscodedAudio.mockResolvedValueOnce({
      getReader: () => ({
        read: jest
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([1, 2]) })
          .mockResolvedValueOnce({ done: true }),
      }),
    });

    const path = await cache.cacheTranscodedTrack("1", streamPath, request);
    expect(fetchTranscodedAudio).toHaveBeenCalledWith(
      streamPath,
      request,
      expect.anything(),
    );
    expect(path).toBe("/caches/prefetch/1_transcoded_aac-128.aac");
    expect(cache.cachedFilePath("1", request)).toBe(path);
    expect(cache.cachedFilePath("1")).toBeNull();
    expect(cache.cachedFilePath("1", { format: "mp3", kbps: 128 })).toBeNull();

    await want(["1"]);
    await finishAll(MB);
    expect(cache.cachedFilePath("1")).toBe("/caches/prefetch/1.flac");
    expect(fs.fakeFileExists(`file://${path}`)).toBe(false);
  });

  it("fetches the tracks up next one at a time, with the session's URL and the proxy headers", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);

    await want(["1", "2"]);

    expect(fs.downloads).toHaveLength(1);
    expect(fs.downloads[0]).toMatchObject({
      url: `${SERVER}/api/library/canonical-stream/12/1?token=token-1`,
      destination: `${DIRECTORY}/1.flac`,
      headers: { "CF-Access-Client-Id": "proxy-id" },
      // A background session started on a locked phone can wait on iOS.
      sessionType: "foreground",
    });

    fs.downloads[0].finish(MB);
    await settle();
    expect(cache.cachedFilePath("1")).toBe("/caches/prefetch/1.flac");
    expect(changed).toHaveBeenLastCalledWith(["1"]);
    expect(fs.downloads[1].url).toBe(
      `${SERVER}/api/library/canonical-stream/12/2?token=token-1`,
    );

    fs.downloads[1].finish(MB);
    await settle();
    expect(fs.downloads).toHaveLength(2);
    // No session token reaches the phone's storage.
    expect(await storage.getItem("audio_cache")).not.toContain("token-1");
  });

  it("names each file by its format, which iOS needs to play it", async () => {
    start();
    cache.setPrefetchWindow(
      [
        { ...track("1"), audioFormat: "WAV" },
        { ...track("2"), audioFormat: "AAC" },
      ],
      null,
      true,
    );
    await settle();
    fs.downloads[0].finish(MB);
    await settle();

    expect(fs.downloads.map((download) => download.destination)).toEqual([
      `${DIRECTORY}/1.wav`,
      `${DIRECTORY}/2.m4a`,
    ]);
  });

  const MP4 = "\0\0\0\x1cftypM4A ";
  it.each([
    { was: "AAC", holds: "FLAC", head: "fLaC\0\0", name: "1.flac" },
    { was: "FLAC", holds: "MPEG-4", head: MP4, name: "1.m4a" },
    { was: null, holds: "MPEG-4", head: MP4, name: "1.m4a" },
    { was: null, holds: "tagged MP3", head: "ID3\x04", name: "1.mp3" },
    { was: "AAC", holds: "bare MP3", head: "\xff\xfb\x90", name: "1.mp3" },
    { was: "AAC", holds: "bare AAC", head: "\xff\xf1\x50", name: "1.aac" },
    { was: "AAC", holds: "WAV", head: "RIFF\0\0\0\0WAVE", name: "1.wav" },
    { was: "AAC", holds: "AIFF", head: "FORM\0\0\0\0AIFF", name: "1.aiff" },
    {
      was: null,
      holds: "Opus",
      head: `OggS${"\0".repeat(24)}OpusHead`,
      name: "1.opus",
    },
    {
      was: null,
      holds: "Vorbis",
      head: `OggS${"\0".repeat(24)}\x01vorbis`,
      name: "1.ogg",
    },
    { was: "AAC", holds: "something else", head: "????", name: "1.m4a" },
  ])(
    "names a file the queue took for $was as the $holds it holds",
    async ({ was, head, name }) => {
      start();
      cache.setPrefetchWindow(
        [{ ...track("1"), audioFormat: was }],
        null,
        true,
      );
      await settle();
      fs.downloads[0].finish(
        MB,
        Uint8Array.from(head, (character) => character.charCodeAt(0)),
      );
      await settle();

      expect(cache.cachedFilePath("1")).toBe(`/caches/prefetch/${name}`);
      expect(await storage.getItem("audio_cache")).toContain(`"${name}"`);
      const fetchedTo = fs.downloads[0].destination;
      expect(fs.fakeFileExists(fetchedTo)).toBe(
        fetchedTo === `${DIRECTORY}/${name}`,
      );
    },
  );

  it("drops a file that won't play, and streams its track until a restart", async () => {
    start();
    await want(["1", "2"]);
    await finishAll(MB);
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);
    const path = cache.cachedFilePath("1")!;

    // A saved copy's path isn't the cache's to drop.
    expect(cache.dropUnplayableFile("1", "/files/1.flac")).toBe(false);
    expect(onDisk()).toEqual(["1", "2"]);

    expect(cache.dropUnplayableFile("1", path)).toBe(true);
    expect(onDisk()).toEqual(["2"]);
    expect(fs.fakeFileExists(`file://${path}`)).toBe(false);
    expect(changed).toHaveBeenCalledWith(["1"]);
    // Passed over with no connection, it says why once.
    expect(cache.takeLostFile("1")).toBe(true);
    expect(cache.takeLostFile("1")).toBe(false);

    await want(["1", "2"], { playing: "3" });
    expect(fs.downloads).toHaveLength(0);
  });

  it("fetches an ALAC track as Aurral's FLAC copy on Android, which can't decode ALAC", async () => {
    start();
    cache.setPrefetchWindow(
      [{ ...track("1"), audioFormat: "ALAC" }],
      null,
      true,
    );
    await settle();

    expect(fs.downloads[0]).toMatchObject(
      IS_ANDROID
        ? {
            url: `${SERVER}/api/library/canonical-stream/12/1?format=flac&token=token-1`,
            destination: `${DIRECTORY}/1.flac`,
          }
        : {
            url: `${SERVER}/api/library/canonical-stream/12/1?token=token-1`,
            destination: `${DIRECTORY}/1.m4a`,
          },
    );
  });

  it("starts no fetch while the player is paused, and lets one under way finish", async () => {
    start();
    await want(["1", "2"], { paused: true });
    expect(fs.downloads).toHaveLength(0);

    await want(["1", "2"]);
    expect(fs.downloads).toHaveLength(1);

    await want(["1", "2"], { paused: true });
    fs.downloads[0].finish(MB);
    await settle();

    expect(fs.downloads[0].cancelled).toBe(false);
    expect(onDisk()).toEqual(["1"]);
    expect(fs.downloads).toHaveLength(1);
  });

  it("drops a fetch the player no longer wants for what it wants now", async () => {
    start();
    await want(["1", "2"]);

    await want(["3", "4"]);

    expect(fs.downloads[0].cancelled).toBe(true);
    expect(fs.downloads[1].destination).toBe(`${DIRECTORY}/3.flac`);
  });

  it("waits for a new token when the server refuses the session", async () => {
    const client = start();
    const refused = jest.fn();
    cache.onPrefetchRefused(refused);
    await want(["1"]);

    fs.downloads[0].fail("server returned HTTP 401");
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(fs.downloads).toHaveLength(1);

    client.setAuthToken("token-2");
    cache.resumePrefetch();
    await settle();

    expect(fs.downloads[1].url).toBe(
      `${SERVER}/api/library/canonical-stream/12/1?token=token-2`,
    );
  });
});

describe("a conversion", () => {
  /**
   * Aurral's converted stream, sent a chunk at a time. Like a real body, it
   * fails once its request is cancelled.
   */
  function converting() {
    let next: {
      resolve: (result: { done: boolean; value?: Uint8Array }) => void;
      reject: (error: Error) => void;
    } | null = null;
    jest
      .mocked(require("@/lib/api/transcoding").fetchTranscodedAudio)
      .mockImplementationOnce(
        async (_path: string, _request: unknown, signal: AbortSignal) => {
          signal.addEventListener("abort", () =>
            next?.reject(new Error("AbortError")),
          );
          return {
            getReader: () => ({
              read: () =>
                new Promise((resolve, reject) => {
                  next = { resolve, reject };
                }),
              cancel: () => Promise.resolve(),
            }),
          };
        },
      );
    return {
      // The fake disk counts a chunk's bytes, so none are held.
      send: (bytes: number) =>
        next?.resolve({
          done: false,
          value: { byteLength: bytes } as Uint8Array,
        }),
      end: () => next?.resolve({ done: true }),
    };
  }

  const request = { format: "aac", kbps: 64 } as const;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("keeps a slow one going for as long as it sends", async () => {
    start();
    const body = converting();
    const path = cache.cacheTranscodedTrack(
      "1",
      "/library/stream/12/1",
      request,
    );
    await settle();
    for (let chunk = 0; chunk < 4; chunk++) {
      await jest.advanceTimersByTimeAsync(20_000);
      body.send(100);
      await settle();
    }
    body.end();

    await expect(path).resolves.toBe(
      "/caches/prefetch/1_transcoded_aac-64.aac",
    );
  });

  it("gives up on one that sends nothing for 30 seconds", async () => {
    start();
    const body = converting();
    const path = cache.cacheTranscodedTrack(
      "1",
      "/library/stream/12/1",
      request,
    );
    await settle();
    body.send(100);
    await settle();
    await jest.advanceTimersByTimeAsync(30_000);

    await expect(path).resolves.toBeNull();
    expect(cache.cachedFilePath("1", request)).toBeNull();
  });

  it("stops one for the track playing, one moved past, or a quality no longer wanted", async () => {
    start();
    const convert = (id: string) =>
      cache.cacheTranscodedTrack(id, `/library/stream/12/${id}`, request);
    converting();
    const passed = convert("1");
    const next = converting();
    const upNext = convert("3");
    converting();
    const oldQuality = convert("4");
    // The player streams it instead.
    converting();
    const playing = convert("2");
    await settle();

    cache.setPrefetchWindow(
      [
        { ...track("3"), transcode: request },
        { ...track("4"), transcode: { format: "mp3", kbps: 128 } },
      ],
      "2",
      false,
    );
    await expect(passed).resolves.toBeNull();
    await expect(oldQuality).resolves.toBeNull();
    await expect(playing).resolves.toBeNull();

    next.send(100);
    await settle();
    next.end();
    await expect(upNext).resolves.toBe(
      "/caches/prefetch/3_transcoded_aac-64.aac",
    );
  });

  describe("checked for a stream that failed", () => {
    const check = () => cache.checkConversion("/library/stream/12/1", request);

    it("says Aurral makes it once its first bytes come, and reads no more", async () => {
      start();
      const cancel = jest.fn(() => Promise.resolve());
      jest
        .mocked(require("@/lib/api/transcoding").fetchTranscodedAudio)
        .mockResolvedValueOnce({
          getReader: () => ({
            read: () =>
              Promise.resolve({ done: false, value: new Uint8Array([1]) }),
            cancel,
          }),
        });

      await expect(check()).resolves.toBe(true);
      expect(cancel).toHaveBeenCalled();
    });

    it("says no when the conversion ends before a byte", async () => {
      start();
      const body = converting();
      const checked = check();
      await settle();
      body.end();

      await expect(checked).resolves.toBe(false);
    });

    it("isn't cut short by Clear Cache, which leaves the playing track be", async () => {
      start();
      const body = converting();
      const checked = check();
      await settle();
      await cache.clearAudioCache();
      body.send(100);

      await expect(checked).resolves.toBe(true);
    });

    it("says no when nothing comes for 30 seconds", async () => {
      start();
      converting();
      const checked = check();
      await settle();
      await jest.advanceTimersByTimeAsync(30_000);

      await expect(checked).resolves.toBe(false);
    });

    it("asks for a session check when the server refuses it", async () => {
      start();
      const refused = jest.fn();
      cache.onPrefetchRefused(refused);
      jest
        .mocked(require("@/lib/api/transcoding").fetchTranscodedAudio)
        .mockRejectedValueOnce(new Error("HTTP 401"));

      await expect(check()).resolves.toBe(false);
      expect(refused).toHaveBeenCalledTimes(1);
      expect(cache.sessionRefused()).toBe(true);
    });
  });

  it("asks once for a session check when the server refuses, and fetches the track again after it", async () => {
    start();
    const refused = jest.fn();
    cache.onPrefetchRefused(refused);
    const fetchTranscodedAudio = jest.mocked(
      require("@/lib/api/transcoding").fetchTranscodedAudio,
    );
    fetchTranscodedAudio.mockRejectedValue(new Error("HTTP 401"));

    cache.setPrefetchWindow([{ ...track("1"), transcode: request }], "0", true);
    await settle();
    await expect(
      cache.cacheTranscodedTrack("2", "/library/stream/12/2", request),
    ).resolves.toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(2);

    const body = converting();
    cache.resumePrefetch();
    await settle();
    body.send(100);
    await settle();
    body.end();
    await settle();

    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(3);
    expect(cache.cachedFilePath("1", request)).toBe(
      "/caches/prefetch/1_transcoded_aac-64.aac",
    );
  });

  it("doesn't fetch a conversion again that came out bigger than the cache", async () => {
    start();
    const fetchTranscodedAudio = jest.mocked(
      require("@/lib/api/transcoding").fetchTranscodedAudio,
    );
    const body = converting();
    const first = cache.cacheTranscodedTrack(
      "1",
      "/library/stream/12/1",
      request,
    );
    await settle();
    body.send(settings.getPlaybackSettings().cacheBytes + 1);

    await expect(first).resolves.toBeNull();
    await expect(
      cache.cacheTranscodedTrack("1", "/library/stream/12/1", request),
    ).resolves.toBeNull();
    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(1);

    // Another setting leaves that be; a bigger cache tries again.
    settings.setPlaybackSettings({ autoplay: false });
    await settle();
    await expect(
      cache.cacheTranscodedTrack("1", "/library/stream/12/1", request),
    ).resolves.toBeNull();
    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(1);
    settings.setPlaybackSettings({ cacheBytes: 2_000_000_000 });
    await settle();
    converting();
    void cache.cacheTranscodedTrack("1", "/library/stream/12/1", request);
    await settle();
    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(2);
  });

  it("counts refusals afresh once a fetch ahead gets through", async () => {
    start();
    const fetchTranscodedAudio = jest.mocked(
      require("@/lib/api/transcoding").fetchTranscodedAudio,
    );
    fetchTranscodedAudio.mockRejectedValueOnce(new Error("HTTP 401"));
    const body = converting();
    cache.setPrefetchWindow([{ ...track("1"), transcode: request }], "0", true);
    await settle();
    cache.resumePrefetch();
    await settle();
    body.send(100);
    await settle();
    body.end();
    await settle();
    expect(cache.cachedFilePath("1", request)).not.toBeNull();

    // Wanted at another quality, it's fetched again and refused every time.
    fetchTranscodedAudio.mockRejectedValue(new Error("HTTP 401"));
    cache.setPrefetchWindow(
      [{ ...track("1"), transcode: { format: "aac", kbps: 128 } }],
      "0",
      true,
    );
    await settle();
    for (let check = 0; check < 5; check++) {
      cache.resumePrefetch();
      await settle();
    }

    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(2 + 3);
  });

  it("stops fetching ahead a track whose stream keeps refusing a session the check calls fine", async () => {
    start();
    const fetchTranscodedAudio = jest.mocked(
      require("@/lib/api/transcoding").fetchTranscodedAudio,
    );
    fetchTranscodedAudio.mockRejectedValue(new Error("HTTP 401"));
    cache.setPrefetchWindow([{ ...track("1"), transcode: request }], "0", true);
    await settle();

    for (let check = 0; check < 5; check++) {
      cache.resumePrefetch();
      await settle();
    }

    expect(fetchTranscodedAudio).toHaveBeenCalledTimes(3);
  });
});

describe("on a weak connection", () => {
  const LOST = "The network connection was lost.";

  /** The newest download, which a task started. */
  function latest() {
    const download = fs.downloads[fs.downloads.length - 1];
    const { receive, restart, failResumable } = download;
    if (!receive || !restart || !failResumable) {
      throw new Error("not a task's download");
    }
    return { ...download, receive, restart, failResumable };
  }

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    {
      platform: "Android",
      drop: () => {
        latest().receive(2 * MB);
        latest().fail(LOST);
      },
      resumeData: String(2 * MB),
      // Aurral sends the rest only of a file unchanged since the first try.
      ifRange: expect.stringMatching(/ GMT$/),
    },
    {
      platform: "iOS",
      drop: () => latest().failResumable(LOST, "ios-resume", 2 * MB),
      resumeData: "ios-resume",
      // Its resume data carries the validators.
      ifRange: undefined,
    },
  ])(
    "goes on from what a dropped fetch got on $platform",
    async ({ drop, resumeData, ifRange }) => {
      start();
      await want(["1"]);

      drop();
      await settle();
      await jest.advanceTimersByTimeAsync(2_000);

      expect(fs.downloads).toHaveLength(2);
      expect(latest()).toMatchObject({
        destination: `${DIRECTORY}/1.flac`,
        resumeData,
      });
      expect(latest().headers["If-Range"]).toEqual(ifRange);
      latest().finish(5 * MB);
      await settle();
      expect(cache.cachedFilePath("1")).toBe("/caches/prefetch/1.flac");
    },
  );

  it("uses up no try on a drop that got further, and gives up after three that got nowhere", async () => {
    start();
    await want(["1", "2"]);

    for (let drop = 0; drop < 4; drop++) {
      latest().receive(MB);
      latest().fail(LOST);
      await settle();
      await jest.advanceTimersByTimeAsync(2_000);
    }
    expect(fs.downloads).toHaveLength(5);
    expect(latest().resumeData).toBe(String(4 * MB));

    for (let drop = 0; drop < 3; drop++) {
      latest().fail(LOST);
      await settle();
      await jest.advanceTimersByTimeAsync(2_000);
    }
    expect(fs.downloads).toHaveLength(8);
    expect(latest().destination).toBe(`${DIRECTORY}/2.flac`);
    expect(fs.fakeFileExists(`${DIRECTORY}/1.flac`)).toBe(false);
  });

  it("waits for the playing song's stream to fill before a fetch, and stops one when it runs short", async () => {
    start();
    let ahead = 5;
    cache.setStreamAheadReader(async () => ahead);
    await want(["1"]);
    await jest.advanceTimersByTimeAsync(4_000);
    expect(fs.downloads).toHaveLength(0);

    ahead = 30;
    await jest.advanceTimersByTimeAsync(2_000);
    expect(fs.downloads).toHaveLength(1);
    latest().receive(MB);
    await settle();

    ahead = 5;
    await jest.advanceTimersByTimeAsync(2_000);
    latest().receive(MB);
    await settle();
    expect(latest().paused).toBe(true);
    await jest.advanceTimersByTimeAsync(4_000);
    expect(fs.downloads).toHaveLength(1);

    ahead = Infinity;
    await jest.advanceTimersByTimeAsync(2_000);
    expect(fs.downloads).toHaveLength(2);
    expect(latest().resumeData).toBe(String(2 * MB));
    latest().finish(5 * MB);
    await settle();
    expect(cache.cachedFilePath("1")).toBe("/caches/prefetch/1.flac");
  });

  it("doesn't stop a fetch again once the server has started it over", async () => {
    start();
    let ahead = Infinity;
    cache.setStreamAheadReader(async () => ahead);
    await want(["1"]);
    latest().receive(MB);
    ahead = 5;
    await jest.advanceTimersByTimeAsync(2_000);
    latest().receive(MB);
    await settle();
    ahead = Infinity;
    await jest.advanceTimersByTimeAsync(2_000);
    expect(latest().resumeData).toBe(String(2 * MB));

    latest().restart(MB);
    ahead = 5;
    await jest.advanceTimersByTimeAsync(2_000);
    latest().receive(MB);
    await settle();

    expect(latest().paused).toBe(false);
  });

  it("holds no fetch back when the player doesn't say what it holds", async () => {
    start();
    cache.setStreamAheadReader(() => new Promise(() => {}));
    await want(["1"]);
    expect(fs.downloads).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(3_000);

    expect(fs.downloads).toHaveLength(1);
  });

  it("deletes what a dropped fetch got once the player no longer wants the track", async () => {
    start();
    await want(["1"]);
    latest().receive(MB);
    latest().fail(LOST);
    await settle();
    expect(fs.fakeFileExists(`${DIRECTORY}/1.flac`)).toBe(true);

    await want(["2"]);

    expect(fs.fakeFileExists(`${DIRECTORY}/1.flac`)).toBe(false);
  });
});

describe("the cache size", () => {
  it("evicts the least recently played first, and tells the player", async () => {
    start();
    let clock = 0;
    jest.spyOn(Date, "now").mockImplementation(() => ++clock);
    settings.setPlaybackSettings({ cacheBytes: 500 * MB });
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);
    await want(["1", "2", "3"]);
    await finishAll(150 * MB);
    // Track 1 plays again after 2 and 3 were fetched.
    cache.markPlayed("1");

    await want(["4"]);
    await finishAll(150 * MB);

    expect(onDisk()).toEqual(["1", "3", "4"]);
    expect(fs.fakeFileExists(`${DIRECTORY}/2.flac`)).toBe(false);
    expect(changed).toHaveBeenCalledWith(["2"]);
  });

  it("fetches no further ahead than it holds, and never evicts the track playing", async () => {
    start();
    settings.setPlaybackSettings({ cacheBytes: 500 * MB });
    await want(["1", "2", "3"]);

    await finishAll(200 * MB);

    // Track 3 didn't fit beside 1 and 2, so it went, and isn't asked for again.
    expect(onDisk()).toEqual(["1", "2"]);
    expect(fs.downloads).toHaveLength(0);

    // Track 1 plays from its file, so it still takes its room.
    await want(["2", "3"], { playing: "1" });
    expect(fs.downloads).toHaveLength(0);

    // Once it's played, it makes room.
    await want(["3", "4"], { playing: "2" });
    await finishAll(200 * MB);

    expect(onDisk()).toEqual(["2", "3"]);
  });
});

describe("Clear Cache", () => {
  it("deletes all but the track playing, and fetches again from the next one", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);
    await want(["1", "2"]);
    await finishAll(MB);
    await want(["3"], { playing: "2" });
    await finishAll(MB);

    await cache.clearAudioCache();
    await settle();

    // Deleting the playing track's file would break a seek.
    expect(onDisk()).toEqual(["2"]);
    expect(fs.fakeFileExists(`${DIRECTORY}/3.flac`)).toBe(false);
    // Track 3 goes back to its stream, and isn't fetched again at once.
    expect(changed).toHaveBeenLastCalledWith(["1", "3"]);
    expect(fs.downloads).toHaveLength(0);

    await want(["4"], { playing: "3" });

    expect(fs.downloads[0].destination).toBe(`${DIRECTORY}/4.flac`);
  });
});

describe("with Wi-Fi Only on", () => {
  it("waits out cellular, and stops a fetch when the phone moves onto it", async () => {
    start({ metered: true });
    settings.setPlaybackSettings({ wifiOnly: true });

    await want(["1"]);
    expect(fs.downloads).toHaveLength(0);

    const [[onChange]] = network.addNetworkStateListener.mock.calls;
    onChange({ isConnected: true, isMetered: false });
    await settle();
    expect(fs.downloads).toHaveLength(1);

    onChange({ isConnected: true, isMetered: true });
    await settle();
    expect(fs.downloads[0].cancelled).toBe(true);
    expect(fs.downloads).toHaveLength(1);
  });
});

describe("sign-out", () => {
  it("deletes every file and the record", async () => {
    start();
    await want(["1", "2"]);
    await finishAll(MB);

    await cache.forgetAudioCache();

    expect(onDisk()).toEqual([]);
    expect(fs.fakeFileExists(`${DIRECTORY}/1.flac`)).toBe(false);
    expect(await storage.getItem("audio_cache")).toBeNull();
  });
});

describe("when Android clears the cache while the app runs", () => {
  function systemDeletes(...names: string[]) {
    names.forEach((name) => new fs.File(`${DIRECTORY}/${name}`).delete());
  }

  it("streams a track whose file is gone, tells the player, names the loss once, and fetches it again", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);
    await want(["1", "2"]);
    await finishAll(MB);

    systemDeletes("1.flac");

    expect(cache.cachedFilePath("1")).toBeNull();
    await settle();
    expect(changed).toHaveBeenLastCalledWith(["1"]);
    expect(onDisk()).toEqual(["2"]);
    expect(cache.takeLostFile("1")).toBe(true);
    expect(cache.takeLostFile("1")).toBe(false);
    expect(fs.downloads.at(-1)?.destination).toBe(`${DIRECTORY}/1.flac`);
  });

  it("looks over its files on each new track, so the tracks ahead stream rather than fail", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);
    await want(["1", "2", "3"]);
    await finishAll(MB);

    systemDeletes("2.flac", "3.flac");
    await want(["2", "3"], { playing: "1" });

    expect(changed).toHaveBeenCalledWith(["2", "3"]);
    expect(fs.downloads.at(-1)?.destination).toBe(`${DIRECTORY}/2.flac`);
  });
});

describe("at launch", () => {
  it("plays files still on the phone, forgets ones that are gone, and deletes strays", async () => {
    const file = (id: string) => ({ name: `${id}.flac`, bytes: MB, usedAt: 1 });
    start({
      record: { version: 2, files: { "1": file("1"), "2": file("2") } },
      files: { "1.flac": MB, "stray.flac": MB },
    });

    await cache.audioCacheReady();

    expect(onDisk()).toEqual(["1"]);
    expect(fs.fakeFileExists(`${DIRECTORY}/stray.flac`)).toBe(false);
  });
});
