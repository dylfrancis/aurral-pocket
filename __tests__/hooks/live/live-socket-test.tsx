jest.mock("@/contexts/auth-context", () => ({
  useAuth: jest.fn(),
}));

jest.mock("@/lib/api/auth", () => ({
  getMe: jest.fn(),
}));

let mockGateway: string | null = null;
jest.mock("@/lib/tailscale", () => ({
  useGatewayUrl: () => mockGateway,
}));

// The native side of the background time. Its count goes on where JS timers
// stop, so a test ends it by calling `mockEnding`.
const mockHold = jest.fn();
const mockRelease = jest.fn();
let mockEnding: ((event: { id: string }) => void) | null = null;
jest.mock("@/modules/background-time", () => {
  // The module looks up its native side as it loads.
  globalThis.expo.modules.BackgroundTime = {
    hold: async (id: string, ms: number) => mockHold(id, ms),
    release: async (id: string) => mockRelease(id),
    addListener: (_: string, listener: (event: { id: string }) => void) => {
      mockEnding = listener;
      return { remove: () => {} };
    },
  };
  return jest.requireActual("@/modules/background-time");
});

import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import { IS_IOS } from "@/constants/platform";
import { useAuth } from "@/contexts/auth-context";
import { useLiveChannel } from "@/hooks/live/use-live-channel";
import { useLiveSocketFollowsSession } from "@/hooks/live/use-live-socket-follows-session";
import { getMe } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { onTrackStarted } from "@/lib/player/player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const mockUseAuth = useAuth as jest.Mock;
const mockGetMe = getMe as jest.Mock;

const SESSION = {
  serverUrl: "https://aurral.example.com",
  token: "session-token",
  customHeaders: {
    "CF-Access-Client-Id": "client-id",
    "CF-Access-Client-Secret": "client-secret",
  },
};

/** Stands in for React Native's WebSocket, with the server's side as methods. */
class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  sent: { type: string; channels?: string[] }[] = [];
  closeCalls = 0;

  constructor(
    public url: string,
    public protocols: unknown,
    public options: { headers: Record<string, string> },
  ) {
    FakeSocket.all.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closeCalls += 1;
  }

  async open() {
    await act(async () => this.onopen?.());
  }

  /** Opens and accepts the token, as Aurral does. */
  async accept() {
    await this.open();
    await this.receive({
      type: "connected",
      clientId: "ws_1",
      subscriptions: ["status"],
      version: "3.0.0",
    });
  }

  async receive(message: object) {
    await act(async () => this.onmessage?.({ data: JSON.stringify(message) }));
  }

  async drop(code = 1006) {
    await act(async () => this.onclose?.({ code }));
  }

  subscriptions() {
    return this.sent.filter((message) => message.type !== "ping");
  }
}

function latest() {
  return FakeSocket.all[FakeSocket.all.length - 1];
}

async function wait(ms: number) {
  await act(async () => jest.advanceTimersByTime(ms));
}

const STAY_MS = 10 * 60_000;

/** Lets time pass on a socket whose server answers every ping. */
async function waitAnswered(socket: FakeSocket, ms: number) {
  for (let left = ms; left > 0; left -= 30_000) {
    await wait(Math.min(30_000, left));
    await socket.receive({ type: "pong", timestamp: 2 });
  }
}

async function moveApp(state: AppStateStatus) {
  const calls = (AppState.addEventListener as jest.Mock).mock.calls;
  for (const [event, listener] of calls) {
    if (event === "change") await act(async () => listener(state));
  }
}

const finished = {
  channel: "plugins",
  timestamp: 1,
  type: "plugin_action_finished",
  ok: true,
  message: "Imported 12 tracks",
};

async function renderLive() {
  const onPlugins = jest.fn();
  const onQueue = jest.fn();
  const view = await renderHook(() => {
    useLiveSocketFollowsSession();
    useLiveChannel("play-queue", ["play_queue_changed"], onQueue);
    return useLiveChannel("plugins", ["plugin_action_finished"], onPlugins);
  });
  return { ...view, onPlugins, onQueue };
}

const originalWebSocket = global.WebSocket;

/** What the phone's own player reports, as the engine would. */
let engineState: Parameters<typeof callbackManager.subscribeToPlaybackState>[0];

beforeAll(() => {
  global.WebSocket = FakeSocket as unknown as typeof WebSocket;
  onTrackStarted(() => {})();
  engineState = jest.mocked(callbackManager.subscribeToPlaybackState).mock
    .calls[0][0];
});

afterAll(() => {
  global.WebSocket = originalWebSocket;
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  FakeSocket.all = [];
  mockUseAuth.mockReturnValue(SESSION);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("live socket", () => {
  it("connects through the Tailscale gateway when the server is reached through it", async () => {
    mockUseAuth.mockReturnValue({
      ...SESSION,
      serverUrl: "http://aurral-host:3002",
    });
    mockGateway = "http://127.0.0.1:47862";
    try {
      await renderLive();
      expect(latest().url).toBe("ws://127.0.0.1:47862/ws?token=session-token");
    } finally {
      mockGateway = null;
    }
  });

  it("connects as the session with its headers and passes on its channels' messages", async () => {
    const { result, onPlugins, onQueue } = await renderLive();
    const socket = latest();

    expect(socket.url).toBe("wss://aurral.example.com/ws?token=session-token");
    expect(socket.options.headers).toEqual(SESSION.customHeaders);
    expect(result.current.isConnected).toBe(false);

    await socket.accept();
    expect(result.current.isConnected).toBe(true);
    expect(socket.subscriptions()).toEqual([
      { type: "subscribe", channels: ["play-queue", "plugins"] },
    ]);

    await socket.receive(finished);
    await socket.receive({ ...finished, type: "plugin_action_started" });
    await socket.receive({ ...finished, channel: "library" });

    expect(onPlugins).toHaveBeenCalledTimes(1);
    expect(onPlugins).toHaveBeenCalledWith(finished);
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("reconnects a dropped connection with backoff and subscribes again", async () => {
    const { result } = await renderLive();
    await latest().accept();

    await latest().drop();
    expect(result.current.isConnected).toBe(false);
    await wait(999);
    expect(FakeSocket.all).toHaveLength(1);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(2);

    // A failed attempt waits twice as long before the next.
    await latest().drop();
    await wait(1999);
    expect(FakeSocket.all).toHaveLength(2);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(3);

    await latest().accept();
    expect(result.current.isConnected).toBe(true);
    expect(latest().subscriptions()).toEqual([
      { type: "subscribe", channels: ["play-queue", "plugins"] },
    ]);

    // Connecting starts the backoff over.
    await latest().drop();
    await wait(1000);
    expect(FakeSocket.all).toHaveLength(4);
  });

  it("replaces a connection that goes silent, connecting or between pings", async () => {
    await renderLive();
    await wait(9_999);
    expect(latest().closeCalls).toBe(0);
    await wait(1);
    expect(latest().closeCalls).toBe(1);
    await wait(1000);
    expect(FakeSocket.all).toHaveLength(2);

    const socket = latest();
    await socket.accept();

    await wait(30_000);
    expect(socket.sent).toContainEqual({ type: "ping" });
    await socket.receive({ type: "pong", timestamp: 2 });
    await wait(10_000);
    expect(socket.closeCalls).toBe(0);

    await wait(20_000);
    await wait(10_000);
    expect(socket.closeCalls).toBe(1);
    await wait(1000);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it("closes in the background and reconnects in the foreground", async () => {
    const { result } = await renderLive();
    const socket = latest();
    await socket.accept();

    await moveApp("inactive");
    expect(socket.closeCalls).toBe(0);

    await moveApp("background");
    expect(socket.closeCalls).toBe(1);
    expect(result.current.isConnected).toBe(false);
    await wait(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    await moveApp("active");
    expect(FakeSocket.all).toHaveLength(2);
    await latest().accept();
    expect(latest().subscriptions()).toEqual([
      { type: "subscribe", channels: ["play-queue", "plugins"] },
    ]);
  });

  it("stays open in the background while the phone plays, for its other players", async () => {
    const { result } = await renderLive();
    const socket = latest();
    await socket.accept();
    await act(async () => engineState("playing", undefined));

    await moveApp("background");
    expect(socket.closeCalls).toBe(0);
    // The screens stop listening meanwhile, and catch up once back.
    expect(socket.sent).toEqual(
      expect.arrayContaining([
        { type: "unsubscribe", channels: ["play-queue"] },
        { type: "unsubscribe", channels: ["plugins"] },
      ]),
    );
    expect(result.current.isConnected).toBe(false);

    // Paused in the background, the phone stays in the list for 10 minutes
    // after its last pause, so the player that paused it can play it again.
    await act(async () => engineState("paused", undefined));
    await waitAnswered(socket, 5 * 60_000);
    await act(async () => engineState("playing", undefined));
    await act(async () => engineState("paused", undefined));
    expect(mockHold).toHaveBeenLastCalledWith(expect.any(String), STAY_MS);
    await waitAnswered(socket, STAY_MS - 1_000);
    expect(socket.closeCalls).toBe(0);
    await wait(1_000);
    expect(socket.closeCalls).toBe(1);
    await act(async () => engineState("stopped", undefined));
  });

  it("counts the 10 minutes from the pause, not from leaving the app", async () => {
    await renderLive();
    const socket = latest();
    await socket.accept();
    await act(async () => engineState("playing", undefined));
    await act(async () => engineState("paused", undefined));
    await waitAnswered(socket, 4 * 60_000);
    expect(mockHold).not.toHaveBeenCalled();

    // Android stops JS timers in the background, so the module counts.
    await moveApp("background");
    expect(mockHold).toHaveBeenCalledTimes(1);
    expect(mockHold).toHaveBeenCalledWith(expect.any(String), 6 * 60_000);
    await waitAnswered(socket, 6 * 60_000 - 1_000);
    expect(socket.closeCalls).toBe(0);
    await wait(1_000);
    expect(socket.closeCalls).toBe(1);
    await act(async () => engineState("stopped", undefined));
  });

  it("closes when the module says the background time is up, then gives it back", async () => {
    await renderLive();
    const socket = latest();
    await socket.accept();
    await act(async () => engineState("playing", undefined));
    await moveApp("background");
    expect(mockHold).not.toHaveBeenCalled();

    await act(async () => engineState("paused", undefined));
    expect(mockHold).toHaveBeenCalledTimes(1);
    const [id] = mockHold.mock.calls[0];

    // With no JS timer run: iOS is about to suspend the app, or Android's
    // 10 minutes are up.
    await act(async () => mockEnding?.({ id }));
    expect(socket.closeCalls).toBe(1);
    if (IS_IOS) {
      // iOS may suspend the app once the close is on its way.
      expect(mockRelease).not.toHaveBeenCalled();
      await wait(1_000);
    }
    expect(mockRelease).toHaveBeenCalledWith(id);

    // Leaving the app again gets more time, still within the 10 minutes.
    await moveApp("active");
    await latest().accept();
    await moveApp("background");
    expect(mockHold).toHaveBeenCalledTimes(2);
    expect(latest().closeCalls).toBe(0);
    await act(async () => engineState("stopped", undefined));
  });

  it("ignores the ending of a hold it gave up", async () => {
    await renderLive();
    const socket = latest();
    await socket.accept();
    await act(async () => engineState("playing", undefined));
    await moveApp("background");
    await act(async () => engineState("paused", undefined));
    const [first] = mockHold.mock.calls[0];

    // Played and paused again before the first hold's end came through.
    await act(async () => engineState("playing", undefined));
    await act(async () => engineState("paused", undefined));
    await act(async () => mockEnding?.({ id: first }));

    expect(socket.closeCalls).toBe(0);
    await act(async () => engineState("stopped", undefined));
  });

  it.each([
    [
      "the player stops, as Android's does at the end of the queue",
      ["stopped"],
    ],
    ["the paused player stops", ["paused", "stopped"]],
  ] as const)("closes in the background at once when %s", async (_, states) => {
    await renderLive();
    const socket = latest();
    await socket.accept();
    await act(async () => engineState("playing", undefined));
    await moveApp("background");

    for (const state of states) {
      await act(async () => engineState(state, undefined));
    }

    expect(socket.closeCalls).toBe(1);
  });

  it("closes a socket the app gave up on while it was still connecting", async () => {
    await renderLive();
    const socket = latest();

    await moveApp("background");
    // Android drops a close sent before the socket opens.
    await socket.open();

    expect(socket.closeCalls).toBe(2);
  });

  it("closes on sign-out and stays closed", async () => {
    const { rerender } = await renderLive();
    const socket = latest();
    await socket.accept();

    mockUseAuth.mockReturnValue({ ...SESSION, token: null });
    await rerender({});

    expect(socket.closeCalls).toBe(1);
    await wait(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it.each([
    ["accepts the session", 2, () => ({ user: { id: 1 } })],
    [
      "can't be reached",
      2,
      () => {
        throw new ApiError(0, "Unable to reach server. Check your connection.");
      },
    ],
    // Re-auth brings a new token, and the new token reopens the socket.
    [
      "says the session is gone",
      1,
      () => {
        throw new ApiError(401, "Session expired");
      },
    ],
  ])(
    "holds a refused token until the server %s",
    async (_, sockets, answer) => {
      let settle: () => void = () => {};
      mockGetMe.mockReturnValue(
        new Promise((resolve, reject) => {
          settle = () => {
            try {
              resolve(answer());
            } catch (error) {
              reject(error);
            }
          };
        }),
      );
      await renderLive();
      await latest().open();

      await latest().drop(4401);

      expect(mockGetMe).toHaveBeenCalledTimes(1);
      await wait(60_000);
      expect(FakeSocket.all).toHaveLength(1);

      await act(async () => settle());
      await wait(1000);
      expect(FakeSocket.all).toHaveLength(sockets);
    },
  );

  it("unsubscribes from a channel once nothing on screen hears it", async () => {
    await renderLive();
    const socket = latest();
    await socket.accept();

    const first = await renderHook(() =>
      useLiveChannel("library", ["library_scan_completed"], () => {}),
    );
    const second = await renderHook(() =>
      useLiveChannel("library", ["release_metadata_refreshed"], () => {}),
    );
    await first.unmount();
    await second.unmount();

    expect(socket.subscriptions().slice(1)).toEqual([
      { type: "subscribe", channels: ["library"] },
      { type: "unsubscribe", channels: ["library"] },
    ]);
  });
});
