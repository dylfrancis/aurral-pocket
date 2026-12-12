import { Platform } from "react-native";
import { IS_ANDROID } from "@/constants/platform";
import { audioFormatLabel } from "@/lib/player/audio-format";
import type { Track } from "@/lib/types/library";
import { iosPlaysOggOpus } from "@/modules/audio-output";

export const TRANSCODE_FORMATS = ["mp3", "aac", "opus"] as const;
export type TranscodeFormat = (typeof TRANSCODE_FORMATS)[number];
export const TRANSCODE_BITRATES = [64, 96, 128, 160, 192, 224, 256, 320];

export type TranscodeProfile = {
  format: TranscodeFormat | null;
  kbps: number;
  losslessOnly: boolean;
};
export type TranscodingSettings = {
  cellular: TranscodeProfile;
  wifi: TranscodeProfile;
  /** What offline saves keep. The original when its format is null. */
  offline: TranscodeProfile;
  preferLosslessOnWifi: boolean;
  /**
   * Online, a song saved at a lower quality plays its saved copy. Off, it
   * streams when the Cellular or Wi-Fi profile asks for more.
   */
  playSavedCopies: boolean;
  fallbackFormat: TranscodeFormat | null;
};
export type TranscodeRequest = {
  format: TranscodeFormat;
  kbps: number;
  required?: true;
};

const DEFAULT_PROFILE: TranscodeProfile = {
  format: null,
  kbps: 128,
  losslessOnly: false,
};
export const DEFAULT_TRANSCODING: TranscodingSettings = {
  cellular: DEFAULT_PROFILE,
  wifi: DEFAULT_PROFILE,
  offline: DEFAULT_PROFILE,
  preferLosslessOnWifi: false,
  playSavedCopies: true,
  fallbackFormat: null,
};

export const TRANSCODE_OUTPUT = {
  mp3: {
    label: "MP3",
    container: "mp3",
    extension: "mp3",
    mime: ["audio/mpeg", "audio/mp3"],
  },
  aac: {
    label: "AAC",
    container: "adts",
    extension: "aac",
    mime: ["audio/aac", "audio/aacp"],
  },
  opus: {
    label: "Opus",
    container: "ogg",
    extension: "opus",
    mime: ["audio/ogg", "application/ogg"],
  },
} as const;

export function supportsTranscodeFormat(format: TranscodeFormat): boolean {
  // Aurral serves Opus in Ogg, which iOS plays from 18.4.
  return format !== "opus" || IS_ANDROID || iosPlaysOggOpus();
}

/** Opus takes 256 kbps a channel at most, so a mono song fails above that. */
const OPUS_MAX_KBPS = 256;

/** The bitrate a format converts at when `kbps` is chosen. */
export function transcodeKbps(
  format: TranscodeFormat | null,
  kbps: number,
): number {
  return format === "opus" ? Math.min(kbps, OPUS_MAX_KBPS) : kbps;
}

/**
 * Android has no ALAC decoder, so an ALAC file plays from Aurral's FLAC copy,
 * which stays lossless and is served with byte ranges like the original. So
 * does an .m4a of unknown codec, as another Aurral player sends: it may be ALAC.
 */
export function needsFlacCopy(audioFormat: string | null | undefined): boolean {
  const format = audioFormat?.toLowerCase();
  return IS_ANDROID && (format === "alac" || format === "m4a");
}

type AudioSource = {
  audioFormat?: string | null;
  bitrateKbps?: number | null;
};

function sourceKind(source: AudioSource) {
  const format = source.audioFormat?.toLowerCase();
  const lossless =
    format !== undefined &&
    ["flac", "alac", "wav", "aiff", "ape", "wv", "dsf", "dff"].includes(format);
  const unsupported =
    format !== undefined &&
    (["wma", "ape", "wv", "dsf", "dff"].includes(format) ||
      // iOS misjudges the length of a streamed Ogg file. A conversion plays
      // with Aurral's length, and a saved file is read whole.
      (Platform.OS === "ios" && ["ogg", "vorbis", "opus"].includes(format)));
  return { lossless, unsupported };
}

export function transcodeForSource(
  settings: TranscodingSettings,
  metered: boolean,
  source: AudioSource,
): TranscodeRequest | undefined {
  const profile = metered ? settings.cellular : settings.wifi;
  const { lossless, unsupported } = sourceKind(source);
  if (
    unsupported &&
    settings.fallbackFormat &&
    supportsTranscodeFormat(settings.fallbackFormat)
  ) {
    return {
      format: settings.fallbackFormat,
      kbps: transcodeKbps(settings.fallbackFormat, profile.kbps),
      required: true,
    };
  }
  const kbps = transcodeKbps(profile.format, profile.kbps);
  if (
    !profile.format ||
    !supportsTranscodeFormat(profile.format) ||
    (!metered && settings.preferLosslessOnWifi && lossless) ||
    (profile.losslessOnly && !lossless) ||
    (source.bitrateKbps && source.bitrateKbps <= kbps && !unsupported)
  ) {
    return undefined;
  }
  return {
    format: profile.format,
    kbps,
    ...(unsupported ? { required: true } : {}),
  };
}

/**
 * The copy an offline save keeps, or undefined for the original. As with
 * streaming, a playable source no bigger than the bitrate stays as it is.
 */
export function saveTranscodeFor(
  profile: TranscodeProfile,
  source: AudioSource,
): TranscodeRequest | undefined {
  const { lossless, unsupported } = sourceKind(source);
  const kbps = transcodeKbps(profile.format, profile.kbps);
  if (
    !profile.format ||
    !supportsTranscodeFormat(profile.format) ||
    (profile.losslessOnly && !lossless) ||
    (source.bitrateKbps && source.bitrateKbps <= kbps && !unsupported)
  ) {
    return undefined;
  }
  return { format: profile.format, kbps };
}

/**
 * What a profile has offline saves keep. With no format, the bitrate and the
 * lossless rule change nothing.
 */
export function saveQualityKey(profile: TranscodeProfile): string {
  return profile.format
    ? `${profile.format}-${transcodeKbps(profile.format, profile.kbps)}-${profile.losslessOnly}`
    : "original";
}

/**
 * What a track would weigh saved at this quality: the server's size, scaled
 * to a conversion's bitrate. Zero when the server didn't say.
 */
export function estimatedSaveBytes(
  track: Pick<Track, "size" | "quality" | "streamFormat" | "bitrateKbps">,
  profile: TranscodeProfile,
): number {
  const bytes = track.size > 0 ? track.size : 0;
  const transcode = saveTranscodeFor(profile, {
    audioFormat: audioFormatLabel(track.quality, track.streamFormat),
    bitrateKbps: track.bitrateKbps,
  });
  if (!transcode || !track.bitrateKbps || track.bitrateKbps <= 0) return bytes;
  return Math.round((bytes * transcode.kbps) / track.bitrateKbps);
}

export function transcodeKey({ format, kbps }: TranscodeRequest): string {
  return `${format}-${kbps}`;
}
