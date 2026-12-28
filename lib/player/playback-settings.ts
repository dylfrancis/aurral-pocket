import { useSyncExternalStore } from "react";
import { activeAccountId } from "@/lib/account-scope";
import { isSyncingSettings } from "@/lib/accounts";
import { createListeners } from "@/lib/listeners";
import { settingsChanged } from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import {
  DEFAULT_TRANSCODING,
  TRANSCODE_BITRATES,
  TRANSCODE_FORMATS,
  type TranscodeProfile,
  type TranscodingSettings,
} from "@/lib/player/transcoding";

/**
 * Settings › Playback and Storage, kept on the phone, not on the server. Each
 * account has its own listening choices (see accountChoices). The rest is
 * about the phone, and the same for every account.
 */
export type PlaybackSettings = {
  nowPlayingLayout: TrackFieldSetting[];
  showQualityBadges: boolean;
  /** Upcoming tracks fetched to disk while one plays. Zero turns it off. */
  prefetchAhead: number;
  /** The most tracks one play loads. Zero means no limit. */
  queueLimit: number;
  /** Bytes the fetched-ahead audio may take. Saves don't count. */
  cacheBytes: number;
  /** Fetching ahead and offline saves wait out cellular data. */
  wifiOnly: boolean;
  /** When the queue ends, keep playing similar music from the Library. */
  autoplay: boolean;
  /** Turn down tracks Aurral measures as loud. */
  levelLoudTracks: boolean;
  /** By up to 6 dB, with a limiter. Android before 9 ignores it. */
  turnUpQuietTracks: boolean;
  /** The screen stays on while lyrics show and a song plays. */
  keepScreenOnWithLyrics: boolean;
  /** Offline saves keep each song's lyrics on the phone too. */
  saveLyrics: boolean;
  /**
   * The SD card new offline saves go to, by the card's id. Null for internal
   * storage. Songs already saved stay where they are.
   */
  saveVolume: string | null;
  /** Google's Cast SDK runs only with this on. Change it with setGoogleCast. */
  googleCast: boolean;
  /** Android only: Cast devices the phone relays to, by their list id. */
  castRelayDevices: string[];
  /** What Cast devices get of a song bigger than MP3 320. See CastQuality. */
  castQuality: CastQuality;
  /**
   * The Discord status gets a View on Aurral button, through a public
   * aurral.org link made for each song.
   */
  discordTrackLinks: boolean;
  transcoding: TranscodingSettings;
};

/**
 * Automatic sends MP3 320 only when a device's songs would go through
 * aurral.dev, whose stalls make a speaker that holds seconds of FLAC skip.
 * Original never converts, MP3 320 always does.
 */
export const CAST_QUALITIES = ["automatic", "original", "mp3"] as const;
export type CastQuality = (typeof CAST_QUALITIES)[number];

export const TRACK_FIELDS = {
  format: "Format",
  bitrate: "Bitrate",
  quality: "Quality",
} as const;
export type TrackField = keyof typeof TRACK_FIELDS;
export type TrackFieldSetting = { id: TrackField; enabled: boolean };
const TRACK_FIELD_IDS = Object.keys(TRACK_FIELDS) as TrackField[];

function readTrackLayout(value: Record<string, unknown>): TrackFieldSetting[] {
  const layout: TrackFieldSetting[] = [];
  if (Array.isArray(value.nowPlayingLayout)) {
    for (const field of value.nowPlayingLayout) {
      if (
        field &&
        TRACK_FIELD_IDS.includes(field.id) &&
        typeof field.enabled === "boolean" &&
        !layout.some(({ id }) => id === field.id)
      ) {
        layout.push({ id: field.id, enabled: field.enabled });
      }
    }
  }
  // Earlier versions stored only enabled fields in a fixed order.
  const legacy = value.nowPlayingFields;
  for (const field of DEFAULT_PLAYBACK_SETTINGS.nowPlayingLayout) {
    if (!layout.some(({ id }) => id === field.id)) {
      layout.push(
        Array.isArray(legacy)
          ? { ...field, enabled: legacy.includes(field.id) }
          : field,
      );
    }
  }
  return layout;
}

export const PREFETCH_OPTIONS: readonly number[] = [0, 1, 3, 5, 10];
export const QUEUE_LIMIT_OPTIONS: readonly number[] = [0, 25, 50, 100, 200];
/** Decimal, as both platforms count storage and formatBytes shows it. */
export const CACHE_SIZE_OPTIONS: readonly number[] = [
  500_000_000, 1_000_000_000, 2_000_000_000, 5_000_000_000,
];

/**
 * One track ahead and a gigabyte, so a short drop doesn't stop the music.
 * Autoplay and levelling start on, as they do on the web. Turning quiet tracks
 * up starts off: the web never does, and its limiter can be heard. The screen
 * stays on for lyrics, and saved songs keep theirs, as in other music apps.
 * Google Cast waits to be asked for, since its SDK reports to Google.
 */
export const DEFAULT_PLAYBACK_SETTINGS: PlaybackSettings = {
  nowPlayingLayout: [
    { id: "format", enabled: true },
    { id: "bitrate", enabled: true },
    { id: "quality", enabled: false },
  ],
  showQualityBadges: false,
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
  discordTrackLinks: false,
  transcoding: DEFAULT_TRANSCODING,
};

let settings: PlaybackSettings = DEFAULT_PLAYBACK_SETTINGS;
/** Changed before the stored record was read; those win over it. */
let edits: Partial<PlaybackSettings> = {};
let loaded: Promise<void> | null = null;
let lastWrite: Promise<void> = Promise.resolve();
const listeners = createListeners<[next: PlaybackSettings]>();

function load(): Promise<void> {
  loaded ??= (async () => {
    const stored = parse(await AppStorage.getPlaybackSettings());
    apply({ ...stored, ...edits });
  })();
  return loaded;
}

function apply(next: PlaybackSettings): void {
  const changed = (Object.keys(next) as (keyof PlaybackSettings)[]).some(
    (key) => next[key] !== settings[key],
  );
  settings = next;
  if (changed) listeners.emit(settings);
}

/** Settles once the stored settings are read. Never rejects. */
export function playbackSettingsReady(): Promise<void> {
  return load().catch(() => {});
}

export function getPlaybackSettings(): PlaybackSettings {
  void load();
  return settings;
}

export function setPlaybackSettings(change: Partial<PlaybackSettings>): void {
  const account = activeAccountId();
  edits = { ...edits, ...change };
  apply({ ...settings, ...change });
  // Written once the stored record is read, so its other settings survive.
  lastWrite = lastWrite
    .then(() => load())
    .then(async () => {
      await AppStorage.setPlaybackSettings(JSON.stringify(settings));
      await writeAccountChoices(account);
      settingsChanged(account);
    })
    .catch(() => {});
}

export function playbackSettingsWritten(): Promise<void> {
  return lastWrite;
}

function accountChoices({
  queueLimit,
  autoplay,
  levelLoudTracks,
  turnUpQuietTracks,
  keepScreenOnWithLyrics,
  discordTrackLinks,
  transcoding: { offline: _offline, ...streaming },
}: PlaybackSettings) {
  return {
    queueLimit,
    autoplay,
    levelLoudTracks,
    turnUpQuietTracks,
    keepScreenOnWithLyrics,
    discordTrackLinks,
    transcoding: streaming,
  };
}

function writeAccountChoices(account: string): Promise<void> {
  const choices = JSON.stringify(accountChoices(settings));
  return AppStorage.setAccountPlayback(choices, account);
}

/**
 * Applies the active account's listening choices. One without its own starts
 * from the last account's, so a cellular limit isn't lost by adding one.
 */
export function openAccountPlayback(): Promise<void> {
  const account = activeAccountId();
  lastWrite = lastWrite
    .then(() => load())
    .then(async () => {
      const own = withAccountChoices(
        await AppStorage.getAccountPlayback(account),
      );
      if (!own) {
        // Public song links are each account's own to agree to, unless
        // every account follows one.
        if (!isSyncingSettings())
          apply({ ...settings, discordTrackLinks: false });
        return writeAccountChoices(account);
      }
      apply(own);
      await AppStorage.setPlaybackSettings(JSON.stringify(settings));
    })
    .catch(() => {});
  return lastWrite;
}

function withAccountChoices(raw: string | null): PlaybackSettings | null {
  try {
    const own: unknown = JSON.parse(raw ?? "null");
    if (typeof own !== "object" || own === null) return null;
    const { transcoding, discordTrackLinks } = own as {
      transcoding?: object;
      discordTrackLinks?: unknown;
    };
    return parse(
      JSON.stringify({
        ...settings,
        ...own,
        // Choices saved before the switch existed never agreed to it.
        discordTrackLinks: discordTrackLinks === true,
        transcoding: { ...settings.transcoding, ...transcoding },
      }),
    );
  } catch {
    return null;
  }
}

/** Hear about any setting changing. Returns unsubscribe. */
export function onPlaybackSettingsChange(
  listener: (next: PlaybackSettings) => void,
): () => void {
  void load();
  return listeners.add(listener);
}

function subscribe(onStoreChange: () => void): () => void {
  return onPlaybackSettingsChange(onStoreChange);
}

const getSnapshot = () => settings;

export function usePlaybackSettings(): PlaybackSettings {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** A value from an older or damaged record falls back to its default. */
function parse(raw: string | null): PlaybackSettings {
  if (!raw) return DEFAULT_PLAYBACK_SETTINGS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return DEFAULT_PLAYBACK_SETTINGS;
    }
    const value = parsed as Record<string, unknown>;
    return {
      nowPlayingLayout: readTrackLayout(value),
      showQualityBadges: value.showQualityBadges === true,
      prefetchAhead: oneOf(
        value.prefetchAhead,
        PREFETCH_OPTIONS,
        DEFAULT_PLAYBACK_SETTINGS.prefetchAhead,
      ),
      queueLimit: oneOf(
        value.queueLimit,
        QUEUE_LIMIT_OPTIONS,
        DEFAULT_PLAYBACK_SETTINGS.queueLimit,
      ),
      cacheBytes: oneOf(
        value.cacheBytes,
        CACHE_SIZE_OPTIONS,
        DEFAULT_PLAYBACK_SETTINGS.cacheBytes,
      ),
      wifiOnly:
        typeof value.wifiOnly === "boolean"
          ? value.wifiOnly
          : DEFAULT_PLAYBACK_SETTINGS.wifiOnly,
      autoplay:
        typeof value.autoplay === "boolean"
          ? value.autoplay
          : DEFAULT_PLAYBACK_SETTINGS.autoplay,
      levelLoudTracks:
        typeof value.levelLoudTracks === "boolean"
          ? value.levelLoudTracks
          : DEFAULT_PLAYBACK_SETTINGS.levelLoudTracks,
      turnUpQuietTracks:
        typeof value.turnUpQuietTracks === "boolean"
          ? value.turnUpQuietTracks
          : DEFAULT_PLAYBACK_SETTINGS.turnUpQuietTracks,
      keepScreenOnWithLyrics:
        typeof value.keepScreenOnWithLyrics === "boolean"
          ? value.keepScreenOnWithLyrics
          : DEFAULT_PLAYBACK_SETTINGS.keepScreenOnWithLyrics,
      saveLyrics:
        typeof value.saveLyrics === "boolean"
          ? value.saveLyrics
          : DEFAULT_PLAYBACK_SETTINGS.saveLyrics,
      saveVolume:
        typeof value.saveVolume === "string" && value.saveVolume
          ? value.saveVolume
          : DEFAULT_PLAYBACK_SETTINGS.saveVolume,
      googleCast: value.googleCast === true,
      castRelayDevices: Array.isArray(value.castRelayDevices)
        ? value.castRelayDevices.filter(
            (id): id is string => typeof id === "string",
          )
        : DEFAULT_PLAYBACK_SETTINGS.castRelayDevices,
      castQuality:
        CAST_QUALITIES.find((quality) => quality === value.castQuality) ??
        DEFAULT_PLAYBACK_SETTINGS.castQuality,
      discordTrackLinks: value.discordTrackLinks === true,
      transcoding: parseTranscoding(value.transcoding),
    };
  } catch {
    return DEFAULT_PLAYBACK_SETTINGS;
  }
}

function parseTranscoding(raw: unknown): TranscodingSettings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_TRANSCODING;
  const value = raw as Record<string, unknown>;
  return {
    cellular: parseProfile(value.cellular),
    wifi: parseProfile(value.wifi),
    offline: parseProfile(value.offline),
    preferLosslessOnWifi: value.preferLosslessOnWifi === true,
    playSavedCopies: value.playSavedCopies !== false,
    fallbackFormat: parseFormat(value.fallbackFormat),
  };
}

function parseFormat(raw: unknown) {
  return TRANSCODE_FORMATS.find((format) => format === raw) ?? null;
}

function parseProfile(raw: unknown): TranscodeProfile {
  if (typeof raw !== "object" || raw === null) return DEFAULT_TRANSCODING.wifi;
  const value = raw as Record<string, unknown>;
  return {
    format: parseFormat(value.format),
    kbps: oneOf(value.kbps, TRANSCODE_BITRATES, DEFAULT_TRANSCODING.wifi.kbps),
    losslessOnly: value.losslessOnly === true,
  };
}

function oneOf(
  value: unknown,
  options: readonly number[],
  fallback: number,
): number {
  return typeof value === "number" && options.includes(value)
    ? value
    : fallback;
}
