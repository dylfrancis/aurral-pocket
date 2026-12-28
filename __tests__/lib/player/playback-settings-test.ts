import type * as PlaybackSettings from "@/lib/player/playback-settings";

// The settings and the storage mock both keep module state. Each start loads
// fresh copies, as a cold start would, over the record the last one left.
let settings: typeof PlaybackSettings;
let storage: {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

const KEY = "playback_settings";

/** A cold start that finds `record` stored. */
async function start(record: string | null = null, { read = true } = {}) {
  jest.resetModules();
  storage = require("@react-native-async-storage/async-storage");
  if (record) await storage.setItem(KEY, record);
  settings = require("@/lib/player/playback-settings");
  if (read) await settings.playbackSettingsReady();
}

/** Start again from what this run stored. */
async function restart(options?: { read?: boolean }) {
  await start(await storage.getItem(KEY), options);
}

/** Lets the chained storage write land. */
async function settle() {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe("playback settings", () => {
  it("start at one track ahead, a gigabyte of cache, no queue limit, saves on internal storage, Wi-Fi Only, Turn Up Quiet Tracks, Google Cast and Discord song links off, no Cast device relayed to, Automatic Cast quality, and Autoplay, levelling, the lyrics screen and saved lyrics on", async () => {
    await start();

    expect(settings.getPlaybackSettings()).toEqual({
      prefetchAhead: 1,
      queueLimit: 0,
      cacheBytes: 1_000_000_000,
      wifiOnly: false,
      autoplay: true,
      levelLoudTracks: true,
      turnUpQuietTracks: false,
      keepScreenOnWithLyrics: true,
      saveLyrics: true,
      saveVolume: null,
      googleCast: false,
      castRelayDevices: [],
      castQuality: "automatic",
      nowPlayingLayout: [
        { id: "format", enabled: true },
        { id: "bitrate", enabled: true },
        { id: "quality", enabled: false },
      ],
      showQualityBadges: false,
      discordTrackLinks: false,
      transcoding: settings.DEFAULT_PLAYBACK_SETTINGS.transcoding,
    });
  });

  it("keeps the previous audio selections and drops retired fields", async () => {
    await start(
      JSON.stringify({
        nowPlayingFields: ["format", "quality", "album", "size"],
      }),
    );
    expect(settings.getPlaybackSettings().nowPlayingLayout).toEqual([
      { id: "format", enabled: true },
      { id: "bitrate", enabled: false },
      { id: "quality", enabled: true },
    ]);
  });

  it("come back after a restart", async () => {
    await start();
    settings.setPlaybackSettings({
      prefetchAhead: 3,
      wifiOnly: true,
      autoplay: false,
      levelLoudTracks: false,
      turnUpQuietTracks: true,
      keepScreenOnWithLyrics: false,
      saveLyrics: false,
      saveVolume: "1234-ABCD",
      googleCast: true,
      castRelayDevices: ["kitchen"],
      castQuality: "original",
      nowPlayingLayout: [
        { id: "quality", enabled: true },
        { id: "bitrate", enabled: false },
        { id: "format", enabled: true },
      ],
      showQualityBadges: true,
      discordTrackLinks: true,
    });
    const transcoding = {
      ...settings.DEFAULT_PLAYBACK_SETTINGS.transcoding,
      cellular: { format: "mp3", kbps: 192, losslessOnly: true },
      offline: { format: "aac", kbps: 256, losslessOnly: false },
      playSavedCopies: false,
    } as const;
    settings.setPlaybackSettings({
      cacheBytes: 5_000_000_000,
      transcoding,
    });
    await settle();

    await restart();

    expect(settings.getPlaybackSettings()).toEqual({
      prefetchAhead: 3,
      queueLimit: 0,
      cacheBytes: 5_000_000_000,
      wifiOnly: true,
      autoplay: false,
      levelLoudTracks: false,
      turnUpQuietTracks: true,
      keepScreenOnWithLyrics: false,
      saveLyrics: false,
      saveVolume: "1234-ABCD",
      googleCast: true,
      castRelayDevices: ["kitchen"],
      castQuality: "original",
      nowPlayingLayout: [
        { id: "quality", enabled: true },
        { id: "bitrate", enabled: false },
        { id: "format", enabled: true },
      ],
      showQualityBadges: true,
      discordTrackLinks: true,
      transcoding,
    });
  });

  it("keep the stored ones when one changes before they're read", async () => {
    await start();
    settings.setPlaybackSettings({ prefetchAhead: 10 });
    await settle();

    await restart({ read: false });
    settings.setPlaybackSettings({ queueLimit: 50 });
    await settle();
    await restart();

    expect(settings.getPlaybackSettings()).toEqual(
      expect.objectContaining({ prefetchAhead: 10, queueLimit: 50 }),
    );
  });

  // The switch makes a public page for every song, so one account turning it
  // on mustn't turn it on for another.
  it.each([
    [
      "choices from before the switch existed",
      JSON.stringify({ autoplay: false }),
    ],
    ["no choices of its own yet", null],
  ])(
    "leave Share Track Details off for an account with %s",
    async (_case, own) => {
      await start(
        JSON.stringify({
          ...settings?.DEFAULT_PLAYBACK_SETTINGS,
          discordTrackLinks: true,
        }),
      );
      if (own) await storage.setItem("account_playback.2", own);
      require("@/lib/account-scope").setActiveScope({
        accountId: "2",
        serverId: "2",
      });

      await settings.openAccountPlayback();

      expect(settings.getPlaybackSettings().discordTrackLinks).toBe(false);
    },
  );

  it("fall back to the default for a value no longer offered, or not yet stored", async () => {
    const wifi = { format: "aac", kbps: 192, losslessOnly: false };
    await start(
      JSON.stringify({
        prefetchAhead: 7,
        queueLimit: 100,
        cacheBytes: 3,
        castQuality: "flac",
        transcoding: { wifi },
      }),
    );

    // A record from before Autoplay, levelling, the lyrics screen, saved
    // lyrics and Offline Saves existed turns them on, or keeps saves at the
    // original, as for a new install.
    expect(settings.getPlaybackSettings()).toEqual({
      prefetchAhead: 1,
      queueLimit: 100,
      cacheBytes: 1_000_000_000,
      wifiOnly: false,
      autoplay: true,
      levelLoudTracks: true,
      turnUpQuietTracks: false,
      keepScreenOnWithLyrics: true,
      saveLyrics: true,
      saveVolume: null,
      googleCast: false,
      castRelayDevices: [],
      castQuality: "automatic",
      nowPlayingLayout: [
        { id: "format", enabled: true },
        { id: "bitrate", enabled: true },
        { id: "quality", enabled: false },
      ],
      showQualityBadges: false,
      discordTrackLinks: false,
      transcoding: { ...settings.DEFAULT_PLAYBACK_SETTINGS.transcoding, wifi },
    });
  });
});
