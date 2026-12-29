jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

/** The relay's keys, one per URL, as the Go side gives them. */
const mockRelayKeys = new Map<string, string>();

// A phone that can relay, as Android's is.
jest.mock("@/modules/tailscale", () => ({
  ...jest.requireActual("@/modules/tailscale"),
  canRelayToCast: true,
  startCastRelay: jest.fn(() => Promise.resolve("http://192.168.1.20:47863")),
  castRelayUrls: jest.fn((urls: string[]) =>
    Promise.resolve(
      urls.map((url) => {
        if (!mockRelayKeys.has(url))
          mockRelayKeys.set(url, `k${mockRelayKeys.size}`);
        return `http://192.168.1.20:47863/${mockRelayKeys.get(url)}`;
      }),
    ),
  ),
  stopCastRelay: jest.fn(() => Promise.resolve()),
}));

import { setAuthToken, setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import { setCastLocalAddress } from "@/lib/cast-local-address";
import { setPlaybackSettings } from "@/lib/player/playback-settings";
import {
  forgetQueue,
  onCastFailed,
  playQueueFrom,
  setCastQuality,
  setCastRelay,
} from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";
import { queryClient } from "@/lib/query-client";
import { connectedCastDevice } from "@/modules/cast-devices";
import {
  castRelayUrls,
  startCastRelay,
  stopCastRelay,
} from "@/modules/tailscale";
import { fetch } from "expo/fetch";
import { Cast, type TrackItem } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const cast = Cast as jest.Mocked<typeof Cast>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;
const relayUrls = jest.mocked(castRelayUrls);
const startRelay = jest.mocked(startCastRelay);

const GATEWAY = "http://127.0.0.1:47862";
const SERVER = "https://test.example";
const KITCHEN = { id: "kitchen-route", address: "192.168.1.30" };

const dummy = {
  albumTitle: "Dummy",
  artistName: "Portishead",
  coverPath: null,
  artworkUrl: null,
  albumMbid: null,
  artistMbid: null,
};

/** A song as the queue holds it on `server`, which the app reaches. */
function song(id: string, server: string): PlayerTrack {
  return {
    id,
    title: `Song ${id}`,
    artist: "Portishead",
    album: "Dummy",
    duration: 300,
    url: `${server}/api/library/stream/12/${id}?token=t`,
    artwork: null,
    streamPath: `/library/stream/12/${id}`,
    coverPath: "/api/library/artwork/album/12",
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    audioFormat: "FLAC",
  };
}

let trackChange: (track: TrackItem) => void;
let state: Parameters<typeof manager.subscribeToPlaybackState>[0];
let castStateChange: () => void;
let needsCastUrls: (tracks: TrackItem[]) => void;

beforeAll(() => {
  setAuthToken("t");
  // Wires the player to the engine.
  onCastFailed(() => {});
  trackChange = manager.subscribeToTrackChange.mock.calls[0][0] as never;
  state = manager.subscribeToPlaybackState.mock.calls[0][0];
  castStateChange = cast.onCastStateChange.mock.calls[0][0] as never;
  needsCastUrls = cast.onTracksNeedCastUrls.mock.calls[0][0];
});

function setCasting(on: boolean): void {
  cast.isCasting.mockReturnValue(on);
  cast.getCastState.mockReturnValue(on ? "connected" : "not_connected");
  cast.getCastDeviceName.mockReturnValue(on ? "Kitchen" : null);
}

async function playOn(server: string): Promise<void> {
  setBaseUrl(server);
  const songs = [song("1", server), song("2", server)];
  await playQueueFrom(songs, "1", dummy, { shuffle: false });
  trackChange(songs[0] as unknown as TrackItem);
  state("playing");
}

async function connect(): Promise<void> {
  setCasting(true);
  castStateChange();
  needsCastUrls([{ id: "1" } as TrackItem]);
  await settle();
}

/** The relay's native calls and the URLs' answer land. */
const settle = () => jest.advanceTimersByTimeAsync(0);

/** What the device was last given, by queue entry. */
const given = () => cast.setCastUrls.mock.lastCall?.[0] ?? {};

beforeEach(() => {
  jest.useFakeTimers();
  setCasting(false);
  castStateChange();
  jest.mocked(connectedCastDevice).mockResolvedValue(KITCHEN);
  jest.clearAllMocks();
});

afterEach(async () => {
  setCasting(false);
  castStateChange();
  await forgetQueue();
  setCustomHeaders({});
  setPlaybackSettings({ castRelayDevices: [] });
  jest.useRealTimers();
});

it("passes songs and covers on through the phone when the device can't reach the server", async () => {
  await playOn(GATEWAY);
  await connect();

  expect(startRelay).toHaveBeenCalledWith({
    peer: "192.168.1.30",
    origin: GATEWAY,
    headers: {},
    port: 47863,
  });
  const cover = `${GATEWAY}/api/library/artwork/album/12?w=512&token=t`;
  expect(relayUrls).toHaveBeenCalledWith([
    `${GATEWAY}/api/library/stream/12/1?token=t`,
    cover,
    `${GATEWAY}/api/library/stream/12/2?token=t`,
  ]);
  const [stream, relayedCover, next] = await relayUrls.mock.results[0].value;
  expect(given()["2"]).toMatch(new RegExp(`^${next}#`));
  expect(given()["1"]).toBe(
    `${stream}#type=audio/flac&art=${encodeURIComponent(relayedCover)}`,
  );
  // The phone's own address carries none of the server's.
  expect(Object.values(given()).join()).not.toMatch(/token|127\.0\.0\.1/);
});

it("fetches straight from the server for a device the listener didn't relay to", async () => {
  await playOn(SERVER);
  await connect();

  expect(startRelay).not.toHaveBeenCalled();
  expect(given()["1"]).toBe(
    `${SERVER}/api/library/stream/12/1?token=t#type=audio/flac`,
  );
});

it("relays to a device the listener chose, with the headers the server's proxy wants", async () => {
  setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
  setCastRelay(KITCHEN.id, true);
  await playOn(SERVER);
  await connect();

  expect(startRelay).toHaveBeenCalledWith(
    expect.objectContaining({
      origin: SERVER,
      headers: { "CF-Access-Client-Id": "proxy-id" },
    }),
  );
  expect(given()["1"]).toMatch(/^http:\/\/192\.168\.1\.20:47863\//);
});

it("moves the songs still to come when the relay is turned on for the device playing, and back off", async () => {
  await playOn(SERVER);
  await connect();
  expect(given()["2"]).toMatch(/^https:\/\/test\.example\//);

  setCastRelay(KITCHEN.id, true);
  await settle();
  expect(given()["2"]).toMatch(/^http:\/\/192\.168\.1\.20:47863\//);

  setCastRelay(KITCHEN.id, false);
  await settle();
  expect(given()["2"]).toMatch(/^https:\/\/test\.example\//);
  // The song playing keeps its relayed URL until the device is left.
  expect(stopCastRelay).not.toHaveBeenCalled();
});

it("closes the relay when the device is left", async () => {
  await playOn(GATEWAY);
  await connect();

  setCasting(false);
  castStateChange();
  await settle();

  expect(stopCastRelay).toHaveBeenCalledTimes(1);
});

it("sends nothing while the relay the server needs can't open, and tries again when asked", async () => {
  // It tries again at once, then each time the engine asks.
  startRelay
    .mockRejectedValueOnce(new Error("no route"))
    .mockRejectedValueOnce(new Error("no route"));
  await playOn(GATEWAY);
  await connect();
  expect(cast.setCastUrls).not.toHaveBeenCalled();

  needsCastUrls([{ id: "1" } as TrackItem]);
  await settle();

  expect(startRelay).toHaveBeenCalledTimes(3);
  expect(given()["1"]).toMatch(/^http:\/\/192\.168\.1\.20:47863\//);
});

const fetchMock = jest.mocked(fetch);

/** Each address that answers, by its start, with the body it answers. */
function answers(bodies: Record<string, unknown>): void {
  fetchMock.mockImplementation(async (url) => {
    const prefix = Object.keys(bodies).find((start) =>
      String(url).startsWith(start),
    );
    if (!prefix) throw new TypeError("Network request failed");
    const body = bodies[prefix];
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => JSON.stringify(body),
      json: async () => body,
    } as never;
  });
}

/** The requests that went to `base`, with what they carried. */
const requestsTo = (base: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).startsWith(base));

/** Aurral's open bootstrap, as it answers at any address. */
const SETUP = {
  status: "ok",
  appVersion: "3.4.0",
  api: { version: 2, features: ["streamFlac"] },
  authRequired: false,
  oidcEnabled: false,
  dateTimeFormat: "browser",
};
/** The same server's, signed in through its own address. */
const SIGNED_IN = {
  ...SETUP,
  authRequired: true,
  timestamp: "2026-12-16T20:00:00.000Z",
  user: { id: 1, username: "ada", role: "user", permissions: {} },
  localNetworkBypass: { enabled: false, eligible: false, active: false },
};

describe("the server's address at home", () => {
  const HOME = "http://192.168.1.10:3001";
  afterEach(async () => {
    fetchMock.mockReset();
    queryClient.clear();
    await setCastLocalAddress("");
  });

  it("plays from the one the listener saved, once it answers, with nothing of the session sent to ask", async () => {
    await setCastLocalAddress(HOME);
    answers({
      [`${SERVER}/api/health/bootstrap`]: SIGNED_IN,
      [`${HOME}/api/health/bootstrap`]: {
        ...SETUP,
        timestamp: "2026-12-16T20:00:01.000Z",
      },
    });
    await playOn(SERVER);
    await connect();

    expect(given()["1"]).toBe(
      `${HOME}/api/library/stream/12/1?token=t#type=audio/flac`,
    );
    for (const [url, init] of requestsTo(HOME)) {
      expect(url).not.toMatch(/token/);
      expect(init?.headers).toBeUndefined();
    }
  });

  it("keeps the server's own address while the saved one doesn't answer", async () => {
    await setCastLocalAddress(HOME);
    answers({ [`${SERVER}/api/health/bootstrap`]: SIGNED_IN });
    await playOn(SERVER);
    await connect();

    expect(requestsTo(HOME)).toHaveLength(1);
    expect(given()["1"]).toBe(
      `${SERVER}/api/library/stream/12/1?token=t#type=audio/flac`,
    );
  });

  it("keeps the server's own address when another Aurral answers at the saved one", async () => {
    await setCastLocalAddress(HOME);
    answers({
      [`${SERVER}/api/health/bootstrap`]: SIGNED_IN,
      // Someone else's server, on the network the device is on now.
      [`${HOME}/api/health/bootstrap`]: { ...SETUP, dateTimeFormat: "24h" },
    });
    await playOn(SERVER);
    await connect();

    expect(given()["1"]).toBe(
      `${SERVER}/api/library/stream/12/1?token=t#type=audio/flac`,
    );
  });

  it("finds it for an admin on an aurral.dev address, among the ones the server lists, by the server's name", async () => {
    answers({
      [`${SERVER}/api/health/bootstrap`]: {
        ...SIGNED_IN,
        connectInstanceId: "home-server",
        user: { id: 1, username: "ada", role: "admin", permissions: {} },
      },
      [`${SERVER}/api/connect`]: {
        lanHints: [
          // Docker's own address, which nothing outside it reaches.
          "http://172.17.0.2:3001",
          "http://192.168.1.11:3001",
          HOME,
        ],
      },
      "http://192.168.1.11:3001/api/health/bootstrap": {
        ...SETUP,
        connectInstanceId: "another-server",
      },
      [`${HOME}/api/health/bootstrap`]: {
        ...SETUP,
        connectInstanceId: "home-server",
      },
    });
    await playOn(SERVER);
    await connect();

    expect(given()["1"]).toBe(
      `${HOME}/api/library/stream/12/1?token=t#type=audio/flac`,
    );
  });
});

describe("Cast Quality", () => {
  const CONNECT = "https://home-server.aurral.dev";
  const HOME = "http://192.168.1.10:3001";
  const original = (base: string, id: string) =>
    `${base}/api/library/stream/12/${id}?token=t#type=audio/flac`;
  const mp3 = (base: string, id: string) =>
    `${base}/api/library/stream/12/${id}?format=mp3&maxBitRate=320&token=t#type=audio/mpeg`;
  const onConnect = { [`${CONNECT}/api/health/bootstrap`]: SIGNED_IN };

  afterEach(async () => {
    fetchMock.mockReset();
    queryClient.clear();
    await setCastLocalAddress("");
    setPlaybackSettings({ castQuality: "automatic" });
  });

  it("sends MP3 320 by default when the songs would come through aurral.dev", async () => {
    answers(onConnect);
    await playOn(CONNECT);
    await connect();

    expect(given()).toEqual({ "1": mp3(CONNECT, "1"), "2": mp3(CONNECT, "2") });
  });

  it("sends the original by default from a home address that answers", async () => {
    await setCastLocalAddress(HOME);
    answers({ ...onConnect, [`${HOME}/api/health/bootstrap`]: SETUP });
    await playOn(CONNECT);
    await connect();

    expect(given()["1"]).toBe(original(HOME, "1"));
  });

  it("sends the original through aurral.dev when the listener picked Original", async () => {
    setPlaybackSettings({ castQuality: "original" });
    answers(onConnect);
    await playOn(CONNECT);
    await connect();

    expect(given()["1"]).toBe(original(CONNECT, "1"));
  });

  it("sends MP3 320 from home too when the listener picked it", async () => {
    setPlaybackSettings({ castQuality: "mp3" });
    await setCastLocalAddress(HOME);
    answers({ ...onConnect, [`${HOME}/api/health/bootstrap`]: SETUP });
    await playOn(CONNECT);
    await connect();

    expect(given()["1"]).toBe(mp3(HOME, "1"));
  });

  it("relays MP3 320 by default when the phone fetches through aurral.dev", async () => {
    setCastRelay(KITCHEN.id, true);
    answers(onConnect);
    await playOn(CONNECT);
    await connect();

    expect(relayUrls).toHaveBeenCalledWith(
      expect.arrayContaining([mp3(CONNECT, "1").split("#")[0]]),
    );
    expect(given()["1"]).toMatch(
      /^http:\/\/192\.168\.1\.20:47863\/.*#type=audio\/mpeg/,
    );
  });

  it("moves the songs still to come when the listener changes it", async () => {
    answers(onConnect);
    await playOn(CONNECT);
    await connect();
    expect(given()["2"]).toBe(mp3(CONNECT, "2"));

    setCastQuality("original");
    await settle();

    expect(given()["2"]).toBe(original(CONNECT, "2"));
  });
});
