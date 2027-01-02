import type * as AudioCache from "@/lib/offline/audio-cache";
import type * as HeadCache from "@/lib/offline/head-cache";
import type * as Settings from "@/lib/player/playback-settings";
import type * as FakeFileSystem from "@/test-support/expo-file-system";

jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

// As in audio-cache-test.ts, each test loads fresh copies of what keeps state.
let cache: typeof AudioCache;
let headCache: typeof HeadCache;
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
let request: jest.Mock;

const SERVER = "https://music.example";
const FILES = "file:///caches/prefetch";
const HEADS = "file:///caches/heads";
const MB = 1_000_000;
// A 200-second song of 40 MB: 10 seconds, and 2 MB for tags the fake file
// doesn't have.
const FULL = 40 * MB;
const HEAD = 4 * MB;
const CHANGED = "Fri, 18 Dec 2026 10:00:00 GMT";
/** Its tenth holds 12 heads. */
const CACHE = 500 * MB;

/** The server's file of 40 MB, as it answers a request for part of it. */
function serveParts(lastModified = () => CHANGED) {
  request.mockReset();
  request.mockImplementation(async (_url: string, { headers, signal }: any) => {
    if (signal.aborted) throw new Error("AbortError");
    const [from, last] = headers.Range.match(/\d+/g).map(Number);
    const sent: Record<string, string> = {
      "content-range": `bytes ${from}-${last}/${FULL}`,
      "last-modified": lastModified(),
    };
    return {
      ok: true,
      status: 206,
      headers: { get: (name: string) => sent[name] ?? null },
      arrayBuffer: async () => new ArrayBuffer(last + 1 - from),
    };
  });
}

function refuse(status: number) {
  request.mockResolvedValueOnce({
    ok: false,
    status,
    headers: { get: () => null },
  });
}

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
  request = require("expo/fetch").fetch;
  const client = require("@/lib/api/client");

  client.setBaseUrl(SERVER);
  client.setAuthToken("token-1");
  client.setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
  if (record) void storage.setItem("audio_cache", JSON.stringify(record));
  for (const [uri, bytes] of Object.entries(files)) {
    fs.writeFakeFile(uri, bytes);
  }
  network.getNetworkStateAsync.mockResolvedValue({
    isConnected: true,
    isInternetReachable: true,
    isMetered: metered,
  });
  serveParts();

  settings = require("@/lib/player/playback-settings");
  settings.setPlaybackSettings({ cacheBytes: CACHE });
  cache = require("@/lib/offline/audio-cache");
  headCache = require("@/lib/offline/head-cache");
}

/** Lets storage reads and writes, and the parts of heads, land. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function source(
  id: string,
  copy: HeadCache.StreamCopy = "original",
): HeadCache.HeadSource {
  return {
    streamPath: `/library/canonical-stream/12/${id}`,
    copy,
    audioFormat: "FLAC",
    duration: 200,
  };
}

/** The player moves to `id`, with these files and heads wanted after it. */
async function play(
  id: string | null,
  {
    files = [],
    heads = [],
    copy,
    paused = false,
  }: {
    files?: string[];
    heads?: string[];
    copy?: HeadCache.StreamCopy;
    paused?: boolean;
  } = {},
) {
  cache.setPrefetchWindow(
    files.map((next) => ({
      id: next,
      streamPath: `/library/canonical-stream/12/${next}`,
      audioFormat: "FLAC",
      head: source(next, copy),
    })),
    id,
    !paused,
    heads.map((next) => ({ id: next, head: source(next, copy) })),
  );
  if (id) cache.markPlayed(id);
  await settle();
}

/** Finish each fetch of a file as it starts, until none is left. */
async function finishAll(bytes: number) {
  while (fs.downloads.some((download) => !download.cancelled)) {
    fs.downloads.splice(0).forEach((download) => download.finish(bytes));
    await settle();
  }
}

const ids = (count: number) =>
  Array.from({ length: count }, (_, index) => String(index + 1));

function heads(copy: HeadCache.StreamCopy = "original"): string[] {
  return ids(20).filter((id) => headCache.cachedHead(id, copy));
}

function files(): string[] {
  return ids(20).filter((id) => cache.cachedFilePath(id));
}

/** The tracks whose heads were asked for, in order. */
function asked(): string[] {
  const paths = request.mock.calls.map(
    ([url]) => /canonical-stream\/12\/(\d+)/.exec(url)![1],
  );
  return [...new Set(paths)];
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("the heads of the tracks up next", () => {
  it("are fetched before whole files, with the session's URL and the proxy headers", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);

    await play("1", { files: ["2"], heads: ["2", "3", "4"] });

    expect(heads()).toEqual(["2", "3", "4"]);
    expect(asked()).toEqual(["2", "3", "4"]);
    expect(changed.mock.calls).toEqual([[["2"]], [["3"]], [["4"]]]);
    expect(request.mock.calls[0]).toEqual([
      `${SERVER}/api/library/canonical-stream/12/2?token=token-1`,
      expect.objectContaining({
        headers: {
          "CF-Access-Client-Id": "proxy-id",
          Range: "bytes=0-262143",
        },
      }),
    ]);
    expect(headCache.cachedHead("2", "original")).toEqual({
      path: "/caches/heads/2_original.flac",
      bytes: HEAD,
      totalBytes: FULL,
      since: Date.parse(CHANGED),
    });
    expect(fs.downloads.map((download) => download.destination)).toEqual([
      `${FILES}/2.flac`,
    ]);
    expect(await storage.getItem("audio_cache")).not.toContain("token-1");
  });

  it("don't count as fetched tracks, and go once their file comes", async () => {
    start();
    await play("1", { files: ["2"], heads: ["2", "3"] });
    expect(files()).toEqual([]);

    await finishAll(FULL);

    expect(files()).toEqual(["2"]);
    expect(heads()).toEqual(["3"]);
    expect(fs.fakeFileExists(`${HEADS}/2_original.flac`)).toBe(false);
  });

  it("keep the playing track's until the player moves on, as a seek back reads it", async () => {
    start();
    await play("1", { files: ["2"], heads: ["2"] });
    await play("2");
    fs.downloads[0].finish(FULL);
    await settle();
    expect(files()).toEqual(["2"]);
    expect(heads()).toEqual(["2"]);
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);

    await play("3");
    expect(heads()).toEqual([]);
    // Played again, it plays its file.
    expect(changed).toHaveBeenCalledWith(["2"]);
  });

  it("wait for 5 seconds of the playing song, and files for 20", async () => {
    start();
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    let ahead = 4;
    cache.setStreamAheadReader(async () => ahead);

    await play("1", { files: ["2"], heads: ["2"] });
    await jest.advanceTimersByTimeAsync(4_000);
    expect(request).not.toHaveBeenCalled();

    ahead = 5;
    await jest.advanceTimersByTimeAsync(2_000);
    await settle();
    expect(heads()).toEqual(["2"]);
    expect(fs.downloads).toHaveLength(0);

    ahead = 20;
    await jest.advanceTimersByTimeAsync(2_000);
    expect(fs.downloads).toHaveLength(1);
  });

  it("come in parts of 1 MB, each once the playing song is 5 seconds ahead again", async () => {
    start();
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    let ahead = 5;
    cache.setStreamAheadReader(async () => ahead);
    const answer = request.getMockImplementation()!;
    // Each part takes 20 seconds, and drains the playing song's stream.
    request.mockImplementation(async (...args: unknown[]) => {
      ahead = 4;
      await new Promise((resolve) => setTimeout(resolve, 20_000));
      return answer(...args);
    });

    await play("1", { heads: ["2"] });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(1);

    for (let part = 0; part < 6; part++) {
      ahead = 5;
      await jest.advanceTimersByTimeAsync(22_000);
      await settle();
    }

    expect(heads()).toEqual(["2"]);
    expect(request.mock.calls.map(([, { headers }]) => headers.Range)).toEqual([
      "bytes=0-262143",
      "bytes=262144-1262143",
      "bytes=1262144-2262143",
      "bytes=2262144-3262143",
      "bytes=3262144-3999999",
    ]);
  });

  it("stop a file under way, which goes on from there after", async () => {
    start();
    await play("1", { files: ["2", "3"], heads: ["2", "3"] });
    fs.downloads[0].receive!(10 * MB);

    await play("2", { files: ["3", "4"], heads: ["3", "4"] });
    // The playing track's own file isn't stopped, as nothing would go on with it.
    expect(fs.downloads[0].paused).toBe(false);
    fs.downloads[0].finish(FULL);
    await settle();
    expect(heads()).toEqual(["2", "3", "4"]);

    fs.downloads[1].receive!(10 * MB);
    await play("2", { files: ["3", "4"], heads: ["3", "4", "5"] });

    expect(fs.downloads[1].paused).toBe(true);
    expect(heads()).toEqual(["2", "3", "4", "5"]);
    expect(fs.downloads[2]).toMatchObject({
      destination: `${FILES}/3.flac`,
      resumeData: String(10 * MB),
    });
  });

  it("stop a file that has nothing yet once its first bytes come", async () => {
    start();
    await play("1", { files: ["2"], heads: ["2"] });
    await play("1", { files: ["2"], heads: ["2", "3"] });
    expect(fs.downloads[0].paused).toBe(false);

    fs.downloads[0].receive!(MB);
    await settle();

    expect(fs.downloads[0].paused).toBe(true);
    expect(heads()).toEqual(["2", "3"]);
    expect(fs.downloads[1].resumeData).toBe(String(MB));
  });

  it("aren't fetched while paused, or on cellular with Wi-Fi Only", async () => {
    start({ metered: true });
    settings.setPlaybackSettings({ wifiOnly: true });
    await play("1", { heads: ["2"] });
    expect(request).not.toHaveBeenCalled();

    start();
    await play("1", { heads: ["2"], paused: true });
    expect(request).not.toHaveBeenCalled();
  });

  it("drop a request the player no longer wants", async () => {
    start();
    let signal: AbortSignal | undefined;
    request.mockImplementationOnce(
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          signal = options.signal;
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    await play("1", { heads: ["2"] });

    await play("5", { heads: ["6"] });

    expect(signal?.aborted).toBe(true);
    expect(heads()).toEqual(["6"]);
  });

  it("don't hold whole files back when one fails, and are tried again on the next track", async () => {
    start();
    refuse(500);
    await play("1", { files: ["2"], heads: ["2", "3"] });
    expect(heads()).toEqual(["3"]);
    expect(fs.downloads).toHaveLength(1);

    await play("9", { heads: ["2", "3"] });
    expect(heads()).toEqual(["2", "3"]);
  });

  it("wait for a new token when the server refuses the session", async () => {
    start();
    const refused = jest.fn();
    cache.onPrefetchRefused(refused);
    refuse(401);

    await play("1", { heads: ["2"] });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);

    cache.resumePrefetch();
    await settle();
    expect(heads()).toEqual(["2"]);
  });

  it("aren't kept when the server's file changes partway or it sends no parts", async () => {
    start();
    let minute = 10;
    serveParts(() => `Fri, 18 Dec 2026 10:${minute++}:00 GMT`);
    await play("1", { heads: ["2"] });
    expect(heads()).toEqual([]);

    serveParts();
    const cancel = jest.fn(async () => {});
    request.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: { cancel },
    });
    await play("1", { heads: ["3"] });
    expect(heads()).toEqual([]);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe("an evicted track", () => {
  /** Plays 1 and 2 from files of 200 MB, then 3, whose file needs the room. */
  async function fillCache(copy?: HeadCache.StreamCopy) {
    let clock = 1;
    jest.spyOn(Date, "now").mockImplementation(() => ++clock);
    await play(null, { files: ["1", "2"], copy });
    await finishAll(200 * MB);
    await play("1", { files: ["2"], copy });
    await play("2", { files: ["3"], copy });
    await finishAll(200 * MB);
  }

  it("leaves its head, cut from its file", async () => {
    start();
    const changed = jest.fn();
    cache.onCachedFilesChange(changed);

    await fillCache();

    expect(files()).toEqual(["2", "3"]);
    expect(heads()).toEqual(["1"]);
    expect(headCache.cachedHead("1", "original")).toEqual({
      path: "/caches/heads/1_original.flac",
      bytes: 12 * MB,
      totalBytes: 200 * MB,
      since: expect.any(Number),
    });
    expect(fs.fakeFileExists(`${FILES}/1.flac`)).toBe(false);
    expect(changed).toHaveBeenLastCalledWith(["1"]);
    expect(request).not.toHaveBeenCalled();
  });

  it("has its head fetched when the player streams another copy", async () => {
    start();

    await fillCache("mp4");

    expect(files()).toEqual(["2", "3"]);
    expect(String(request.mock.calls[0][0])).toContain("format=mp4");
    expect(heads("mp4")).toEqual(["1"]);
    // The player can't go on from one copy's head into another.
    expect(heads("original")).toEqual([]);
  });

  it("leaves none when it was a conversion", async () => {
    const transcode = { format: "aac", kbps: 128 } as const;
    const name = "1_transcoded_aac-128.aac";
    start({
      record: {
        version: 2,
        files: { "1": { name, bytes: 400 * MB, usedAt: 1, transcode } },
      },
      files: { [`${FILES}/${name}`]: 400 * MB },
    });

    await play("2", { files: ["3"] });
    await finishAll(200 * MB);

    expect(files()).toEqual(["3"]);
    expect(fs.fakeFileExists(`${FILES}/${name}`)).toBe(false);
    expect(heads()).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });
});

describe("the heads' part of the cache", () => {
  it("is a tenth: the oldest go first, then the furthest ahead", async () => {
    start();
    await play("1", { heads: ["2", "3"] });
    await play("2");
    await play("3");
    const next = ids(20).slice(3, 13);

    await play("4", { heads: next.slice(1) });
    expect(heads()).toEqual(["2", "3", ...next.slice(1)]);

    await play("5", { heads: [...next.slice(2), "14"] });
    // 12 fit, and 2 played the longest ago.
    expect(heads()).toEqual(["2", "3", ...next.slice(1), "14"].slice(-12));

    await play("5", { heads: ids(20).slice(5) });
    // Those past the twelfth aren't fetched, the playing track's counted.
    expect(heads()).toEqual(ids(20).slice(4, 16));
    const requests = request.mock.calls.length;
    await play("5", { heads: ids(20).slice(5), files: ["6"] });
    expect(request).toHaveBeenCalledTimes(requests);
  });

  it("is emptied by Clear Cache but for the playing track's, and by sign-out", async () => {
    start();
    await play("1", { heads: ["2", "3"] });
    await play("2", { heads: ["3"] });

    await cache.clearAudioCache();
    await settle();
    expect(heads()).toEqual(["2"]);

    await cache.forgetAudioCache();
    expect(heads()).toEqual([]);
    expect(fs.fakeFolderExists(HEADS)).toBe(false);
    expect(await storage.getItem("audio_cache")).toBeNull();
  });

  it("outlasts a restart, without files its record doesn't name", async () => {
    start();
    await play("1", { heads: ["2"] });
    const record = JSON.parse((await storage.getItem("audio_cache"))!);

    start({
      record,
      files: {
        [`${HEADS}/2_original.flac`]: HEAD,
        [`${HEADS}/3_original.flac`]: HEAD,
      },
    });
    await cache.audioCacheReady();

    expect(heads()).toEqual(["2"]);
    expect(fs.fakeFileExists(`${HEADS}/3_original.flac`)).toBe(false);
  });

  it("fetches a head again after the player deleted it as out of date", async () => {
    start();
    await play("1", { heads: ["2"] });
    new fs.File(`${HEADS}/2_original.flac`).delete();
    expect(heads()).toEqual([]);

    await play("3", { heads: ["2"] });

    expect(heads()).toEqual(["2"]);
  });
});
