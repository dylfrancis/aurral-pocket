jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockKeychain.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockKeychain.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockKeychain.delete(key);
  }),
  AFTER_FIRST_UNLOCK: "after-first-unlock",
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock-this-device-only",
  WHEN_UNLOCKED: "when-unlocked",
}));

// Android: the song goes through the Discord app, with no sign-in.
jest.mock("@/modules/discord", () => ({
  isDiscordAvailable: true,
  discordNeedsSignIn: false,
  isDiscordAppInstalled: jest.fn(),
  authorizeDiscord: jest.fn(),
  revokeDiscord: jest.fn(),
  connectDiscord: jest.fn(),
  disconnectDiscord: jest.fn(() => Promise.resolve()),
  showOnDiscord: jest.fn(() => Promise.resolve()),
  clearDiscord: jest.fn(() => Promise.resolve()),
  addDiscordStatusListener: () => null,
}));

jest.mock("@/lib/player/player", () => ({
  isPlaybackActive: () => true,
  onProgress: (listener: (progress: unknown) => void) => {
    mockProgress = listener;
    return () => {};
  },
  onPlaybackStateChange: () => () => {},
}));

jest.mock("@/lib/player/playback-settings", () => ({
  getPlaybackSettings: () => ({ discordTrackLinks: false }),
}));

jest.mock("@/lib/settings-sync", () => ({
  onSettingsSyncStarted: jest.fn(),
}));

jest.mock("@/lib/api/share-links", () => ({
  createTrackShareLink: jest.fn(),
}));

import { act, renderHook } from "@testing-library/react-native";
import * as discord from "@/lib/discord";
import type { PlaybackProgress } from "@/lib/player/player";
import * as nativeModule from "@/modules/discord";

const mockKeychain = new Map<string, string>();
let mockProgress: (progress: PlaybackProgress) => void = () => {};

const native = nativeModule as jest.Mocked<typeof nativeModule>;
const ACCOUNT_LINK = "discord_link.2";
/** Moves on an hour a test, so no test's waits reach the next. */
let now = Date.UTC(2026, 11, 9, 12);
let stop: () => void = () => {};

function play(position: number): void {
  mockProgress({
    track: {
      id: "77",
      title: "Idioteque",
      artist: "Radiohead",
      album: "Kid A",
      duration: 309,
      url: "https://test.example/api/library/stream/12/77",
      artwork: null,
      streamPath: null,
      coverPath: null,
      trackMbid: null,
      artistMbid: null,
      albumMbid: null,
      favorite: null,
    },
    position,
    duration: 309,
    seeked: false,
  });
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

beforeEach(async () => {
  jest.clearAllMocks();
  now += 60 * 60 * 1000;
  jest.useFakeTimers({ doNotFake: ["setImmediate"], now });
  mockKeychain.clear();
  stop = discord.startDiscordPresence({ accountId: "2", syncs: false });
  await settle();
});

afterEach(() => {
  stop();
  jest.useRealTimers();
});

it.each([
  [false, false, "Install the Discord app and sign in, then connect it here."],
  [true, true, null],
])(
  "connects only with the Discord app installed (%s), with no sign-in",
  async (installed, linked, error) => {
    native.isDiscordAppInstalled.mockResolvedValue(installed);
    const { result } = await renderHook(() => discord.useDiscord());

    await act(() => discord.linkDiscord());

    expect(native.authorizeDiscord).not.toHaveBeenCalled();
    expect(result.current.linked).toBe(linked);
    expect(result.current.error).toBe(error);
    expect(mockKeychain.has(ACCOUNT_LINK)).toBe(linked);
  },
);

it("hands the song to the Discord app without a connection of its own", async () => {
  mockKeychain.set(ACCOUNT_LINK, JSON.stringify({ throughApp: true }));
  stop();
  stop = discord.startDiscordPresence({ accountId: "2", syncs: false });
  await settle();

  play(10);

  expect(native.connectDiscord).not.toHaveBeenCalled();
  expect(native.showOnDiscord).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Idioteque", startMs: now - 10_000 }),
  );
});

// The Discord app can be signed out, and asking it every few seconds helps no
// one.
it("waits half a minute after a failed update before trying again", async () => {
  mockKeychain.set(ACCOUNT_LINK, JSON.stringify({ throughApp: true }));
  stop();
  stop = discord.startDiscordPresence({ accountId: "2", syncs: false });
  await settle();
  native.showOnDiscord.mockRejectedValueOnce(new Error("not signed in"));

  play(10);
  await settle();
  jest.advanceTimersByTime(10_000);
  play(20);
  expect(native.showOnDiscord).toHaveBeenCalledTimes(1);

  jest.advanceTimersByTime(21_000);
  play(41);
  expect(native.showOnDiscord).toHaveBeenCalledTimes(2);
});
