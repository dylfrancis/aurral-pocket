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

// iOS: Aurral signs in to Discord and connects itself.
jest.mock("@/modules/discord", () => ({
  isDiscordAvailable: true,
  discordNeedsSignIn: true,
  authorizeDiscord: jest.fn(),
  refreshDiscord: jest.fn(),
  revokeDiscord: jest.fn(() => Promise.resolve()),
  connectDiscord: jest.fn(() => Promise.resolve()),
  disconnectDiscord: jest.fn(() => Promise.resolve()),
  showOnDiscord: jest.fn(() => Promise.resolve()),
  clearDiscord: jest.fn(() => Promise.resolve()),
  addDiscordStatusListener: (listener: (status: unknown) => void) => {
    mockStatusListeners.add(listener);
    return { remove: () => mockStatusListeners.delete(listener) };
  },
}));

jest.mock("@/lib/player/player", () => ({
  isPlaybackActive: () => mockPlaying,
  onProgress: (listener: (progress: unknown) => void) => {
    mockProgress = listener;
    return () => {};
  },
  onPlaybackStateChange: (listener: (state: string) => void) => {
    mockPlaybackState = listener;
    return () => {};
  },
}));

jest.mock("@/lib/player/playback-settings", () => ({
  getPlaybackSettings: () => ({ discordTrackLinks: mockTrackLinks }),
}));

jest.mock("@/lib/settings-sync", () => ({
  onSettingsSyncStarted: jest.fn(),
}));

jest.mock("@/lib/api/share-links", () => ({
  createTrackShareLink: jest.fn(),
}));

jest.mock("@/lib/api/library", () => ({
  getAlbumCover: jest.fn(),
}));

import { act, renderHook } from "@testing-library/react-native";
import { setBaseUrl } from "@/lib/api/client";
import { getAlbumCover } from "@/lib/api/library";
import * as shareLinksModule from "@/lib/api/share-links";
import * as discord from "@/lib/discord";
import { onSettingsSyncStarted } from "@/lib/settings-sync";
import type { PlaybackProgress } from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";
import * as nativeModule from "@/modules/discord";

const mockKeychain = new Map<string, string>();
const mockStatusListeners = new Set<(status: unknown) => void>();
let mockProgress: (progress: PlaybackProgress) => void = () => {};
let mockPlaybackState: (state: string) => void = () => {};
let mockPlaying = true;
let mockTrackLinks = false;

/** Moves on an hour a test, so no test's waits reach the next. */
let NOW = Date.UTC(2026, 11, 9, 12);
const ACCOUNT_LINK = "discord_link.2";
const SHARED_LINK = "discord_link_shared";

/** Taken when the module loads, before any test clears the mocks. */
const syncStarted = (onSettingsSyncStarted as jest.Mock).mock.calls[0][0] as (
  from: string,
) => void;
const native = nativeModule as jest.Mocked<typeof nativeModule>;
const shareLinks = shareLinksModule as jest.Mocked<typeof shareLinksModule>;
let stop: () => void = () => {};

function storeLink(key: string, name: string): void {
  mockKeychain.set(
    key,
    JSON.stringify({
      accessToken: `${name}-access`,
      refreshToken: `${name}-refresh`,
      expiresAt: NOW + 7 * 24 * 60 * 60 * 1000,
    }),
  );
}

function track(overrides: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id: "77",
    title: "Everything In Its Right Place",
    artist: "Radiohead",
    album: "Kid A",
    duration: 251,
    url: "https://test.example/api/library/stream/12/77",
    artwork: null,
    streamPath: "/library/stream/12/77",
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    ...overrides,
  };
}

function play(position: number, overrides: Partial<PlayerTrack> = {}): void {
  mockProgress({
    track: track(overrides),
    position,
    duration: 251,
    seeked: false,
  });
}

/** Lets the stored links be read and written, which go one at a time. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function setStatus(status: string, error: string | null = null): void {
  mockStatusListeners.forEach((listener) => listener({ status, error }));
}

async function start(accountId = "2", syncs = false): Promise<void> {
  stop = discord.startDiscordPresence({ accountId, syncs });
  await settle();
}

/** Plays a song until Discord is connected, as a progress report starts it. */
async function connect(): Promise<void> {
  play(10);
  await settle();
  setStatus("Ready");
}

beforeEach(() => {
  jest.clearAllMocks();
  NOW += 60 * 60 * 1000;
  jest.useFakeTimers({ doNotFake: ["setImmediate"], now: NOW });
  mockKeychain.clear();
  mockStatusListeners.clear();
  mockPlaying = true;
  mockTrackLinks = false;
  global.fetch = jest.fn(() => Promise.resolve({ ok: true })) as jest.Mock;
});

afterEach(() => {
  stop();
  jest.useRealTimers();
});

describe("showing the song", () => {
  it("connects with the account's link once a song plays, and shows it once Discord is ready", async () => {
    storeLink(ACCOUNT_LINK, "own");
    await start();

    play(10);
    await settle();
    expect(native.connectDiscord).toHaveBeenCalledWith("own-access");
    expect(native.showOnDiscord).not.toHaveBeenCalled();

    setStatus("Ready");
    play(11);
    expect(native.showOnDiscord).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Everything In Its Right Place",
        artist: "Radiohead",
        album: "Kid A",
        startMs: NOW - 11_000,
        endMs: NOW - 11_000 + 251_000,
      }),
    );
  });

  it("shows nothing without a link", async () => {
    await start();
    play(10);
    await settle();

    expect(native.connectDiscord).not.toHaveBeenCalled();
  });

  // Each report would otherwise be an update, and Discord drops all but about
  // five every 20 seconds.
  it("sends again only when the timer Discord shows would be off", async () => {
    storeLink(ACCOUNT_LINK, "own");
    await start();
    await connect();
    play(11);
    expect(native.showOnDiscord).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5_000);
    play(16);
    expect(native.showOnDiscord).toHaveBeenCalledTimes(1);

    play(120);
    expect(native.showOnDiscord).toHaveBeenCalledTimes(2);
    expect(native.showOnDiscord).toHaveBeenLastCalledWith(
      expect.objectContaining({ startMs: NOW + 5_000 - 120_000 }),
    );
  });

  it("clears the song on pause, and leaves Discord unless the music comes back", async () => {
    storeLink(ACCOUNT_LINK, "own");
    await start();
    await connect();
    play(11);

    mockPlaying = false;
    mockPlaybackState("paused");
    expect(native.clearDiscord).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(8_000);
    expect(native.disconnectDiscord).toHaveBeenCalledTimes(1);
  });

  it("stays connected through a short pause", async () => {
    storeLink(ACCOUNT_LINK, "own");
    await start();
    await connect();
    play(11);

    mockPlaying = false;
    mockPlaybackState("paused");
    jest.advanceTimersByTime(3_000);
    mockPlaying = true;
    play(12);
    jest.advanceTimersByTime(5_000);

    expect(native.disconnectDiscord).not.toHaveBeenCalled();
  });

  it("waits out the last pause before leaving, not an earlier one", async () => {
    storeLink(ACCOUNT_LINK, "own");
    await start();
    await connect();
    play(11);

    mockPlaying = false;
    mockPlaybackState("paused");
    jest.advanceTimersByTime(5_000);
    mockPlaying = true;
    play(16);
    jest.advanceTimersByTime(2_000);
    mockPlaying = false;
    mockPlaybackState("paused");
    jest.advanceTimersByTime(1_000);
    expect(native.disconnectDiscord).not.toHaveBeenCalled();

    jest.advanceTimersByTime(7_000);
    expect(native.disconnectDiscord).toHaveBeenCalledTimes(1);
  });

  it.each([
    [false, 0],
    [true, 1],
  ])(
    "asks for a song link only with Share Track Details on (%s)",
    async (on, asked) => {
      mockTrackLinks = on;
      shareLinks.createTrackShareLink.mockResolvedValue(
        "https://aurral.org/s/sAbCdEfGhIjKlMnO",
      );
      storeLink(ACCOUNT_LINK, "own");
      await start();
      await connect();
      const song = { title: `Idioteque ${on}` };
      play(11, song);
      await settle();
      jest.advanceTimersByTime(5_000);
      play(16, song);

      expect(shareLinks.createTrackShareLink).toHaveBeenCalledTimes(asked);
      expect(native.showOnDiscord).toHaveBeenLastCalledWith(
        expect.objectContaining({
          buttonUrl: on ? "https://aurral.org/s/sAbCdEfGhIjKlMnO" : undefined,
        }),
      );
    },
  );

  describe("the album cover", () => {
    const ARCHIVE = "https://coverartarchive.org/release/r-1/123";

    beforeEach(() => setBaseUrl("https://music.example"));
    afterEach(() => setBaseUrl(""));

    // Discord fetches the image itself, so it can't load one from the server.
    it.each([
      [
        "the cover Aurral finds",
        `${ARCHIVE}-1200.jpg`,
        [],
        `${ARCHIVE}-1200.jpg`,
      ],
      [
        "the original when the archive has no thumbnail yet",
        `${ARCHIVE}-1200.jpg`,
        [`${ARCHIVE}-1200.jpg`],
        `${ARCHIVE}.jpg`,
      ],
      [
        "no cover when only Aurral serves it",
        "/api/library/albums/12/cover",
        [],
        undefined,
      ],
    ])("shows %s", async (name, image, missing: string[], shown) => {
      (getAlbumCover as jest.Mock).mockResolvedValue({
        images: [{ image, front: true }],
      });
      global.fetch = jest.fn((url: string) =>
        Promise.resolve({ ok: !missing.includes(url) }),
      ) as jest.Mock;
      storeLink(ACCOUNT_LINK, "own");
      await start();
      await connect();
      const song = { title: `Kid A ${name}`, albumMbid: `rg-${name}` };
      play(11, song);
      await settle();
      jest.advanceTimersByTime(5_000);
      play(16, song);

      expect(getAlbumCover).toHaveBeenCalledWith(`rg-${name}`, {
        artistName: "Radiohead",
        albumTitle: "Kid A",
      });
      expect(native.showOnDiscord).toHaveBeenLastCalledWith(
        expect.objectContaining({ coverUrl: shown }),
      );
    });
  });
});

describe("whose Discord shows", () => {
  it("shares the open account's link when Sync Settings goes on", async () => {
    storeLink(ACCOUNT_LINK, "own");
    syncStarted("2");
    await settle();
    await start("3", true);

    play(10);
    await settle();

    expect(native.connectDiscord).toHaveBeenCalledWith("own-access");
    expect(mockKeychain.has(ACCOUNT_LINK)).toBe(false);
  });

  it("gives the shared link to the open account when Sync Settings goes off", async () => {
    storeLink(SHARED_LINK, "shared");
    storeLink(ACCOUNT_LINK, "older");
    await start("2", false);

    play(10);
    await settle();

    expect(native.connectDiscord).toHaveBeenCalledWith("shared-access");
    expect(native.revokeDiscord).toHaveBeenCalledWith("older-refresh");
    expect(mockKeychain.has(SHARED_LINK)).toBe(false);
  });

  it("forgets an account's link on the phone and on Discord", async () => {
    storeLink(ACCOUNT_LINK, "own");
    storeLink(SHARED_LINK, "shared");

    await discord.forgetDiscordLink("2");

    expect(native.revokeDiscord).toHaveBeenCalledWith("own-refresh");
    expect(mockKeychain.has(ACCOUNT_LINK)).toBe(false);
    expect(mockKeychain.has(SHARED_LINK)).toBe(true);

    await discord.forgetDiscordLink("2", { shared: true });
    expect(native.revokeDiscord).toHaveBeenCalledWith("shared-refresh");
    expect(mockKeychain.has(SHARED_LINK)).toBe(false);
  });
});

describe("an expiring link", () => {
  function storeExpiringLink(): void {
    mockKeychain.set(
      ACCOUNT_LINK,
      JSON.stringify({
        accessToken: "old-access",
        refreshToken: "old-refresh",
        expiresAt: NOW + 60 * 60 * 1000,
      }),
    );
  }

  it("asks to connect again once Discord refuses to renew it", async () => {
    storeExpiringLink();
    native.refreshDiscord.mockRejectedValue(
      new Error("ErrorType: 3 Error: invalid_grant"),
    );
    await start();
    const { result } = await renderHook(() => discord.useDiscord());

    await act(async () => {
      play(10);
      await settle();
    });

    expect(result.current.linked).toBe(false);
    expect(result.current.error).toBe(
      "Discord no longer lets Aurral show your music. Connect it again.",
    );
    expect(mockKeychain.has(ACCOUNT_LINK)).toBe(false);
    expect(native.connectDiscord).not.toHaveBeenCalled();
  });

  it("stays disconnected when a renewal ends after Disconnect", async () => {
    storeExpiringLink();
    let renew: (tokens: unknown) => void = () => {};
    native.refreshDiscord.mockReturnValue(
      new Promise((resolve) => {
        renew = resolve;
      }) as never,
    );
    await start();
    const { result } = await renderHook(() => discord.useDiscord());
    play(10);
    await settle();

    await act(async () => {
      const unlinking = discord.unlinkDiscord();
      renew({
        accessToken: "new-access",
        refreshToken: "new-refresh",
        expiresIn: 604800,
      });
      await unlinking;
      await settle();
    });

    expect(result.current.linked).toBe(false);
    expect(native.connectDiscord).not.toHaveBeenCalled();
    expect(native.revokeDiscord).toHaveBeenCalledWith("new-refresh");
    expect(mockKeychain.has(ACCOUNT_LINK)).toBe(false);
  });
});

describe("linking", () => {
  it.each([
    ["closing Discord's screen", "ErrorType: 8 Error: access_denied", null],
    [
      "a failed sign-in",
      "ErrorType: 2 Error: network",
      "Couldn’t connect Discord. Try again.",
    ],
  ])("after %s, says %p", async (_case, failure, error) => {
    await start();
    native.authorizeDiscord.mockRejectedValue(new Error(failure));
    const { result } = await renderHook(() => discord.useDiscord());

    await act(() => discord.linkDiscord());

    expect(result.current.error).toBe(error);
    expect(result.current.linked).toBe(false);
  });
});
