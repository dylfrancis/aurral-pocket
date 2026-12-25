import { getServerUrl } from "@/lib/api/client";
import { conversionStreamUrl, flacCopyUrl } from "@/lib/api/transcoding";
import { isFullPreviewUrl } from "@/lib/api/previews";
import { knownPreviewSource, previewUrl } from "@/lib/player/preview-sources";
import type { TranscodeRequest } from "@/lib/player/transcoding";
import type { PlayerTrack } from "@/lib/player/track-item";
import { hostOf } from "@/lib/url";

/*
 * What a Google Cast device plays. It fetches songs from Aurral itself, so it
 * gets the original or a lossless copy, or MP3 320 as the listener's Cast
 * Quality asks, whatever the phone's own files and quality profiles are.
 */

/** What Cast devices decode, by the player's format names. */
const CAST_TYPES: Record<string, string> = {
  aac: "audio/mp4",
  flac: "audio/flac",
  mp3: "audio/mpeg",
  opus: "audio/ogg",
  vorbis: "audio/ogg",
  wav: "audio/wav",
};

/** A lossless copy of a DSD file keeps a sample rate no Cast device takes. */
const DSD_FORMATS = ["dsf", "dff"];
const DSD_CONVERSION: TranscodeRequest = { format: "mp3", kbps: 320 };

export function castConversion(
  item: PlayerTrack,
): TranscodeRequest | undefined {
  return DSD_FORMATS.includes(item.audioFormat?.toLowerCase() ?? "")
    ? DSD_CONVERSION
    : undefined;
}

/**
 * Aurral's stream paths have no extension, so the type goes after the URL,
 * where the engine reads it. Null for a preview until Aurral says what it
 * plays: the device would keep the clip it was given first.
 */
export function castUrl(item: PlayerTrack): string | null {
  if (item.isPreview) return previewCastUrl(item);
  if (!item.streamPath) return item.url;
  const conversion = castConversion(item);
  const converted =
    conversion && conversionStreamUrl(item.streamPath, conversion);
  if (converted) return `${converted}#type=audio/mpeg`;
  const type = CAST_TYPES[item.audioFormat?.toLowerCase() ?? ""];
  if (type) return `${item.url}#type=${type}`;
  // Also for a format Aurral didn't name, which could be ALAC. A FLAC comes
  // back as it is.
  const copy = flacCopyUrl(item.streamPath);
  return copy ? `${copy}#type=audio/flac` : item.url;
}

function previewCastUrl(item: PlayerTrack): string | null {
  const url = previewUrl(item);
  if (url) return isFullPreviewUrl(url) ? `${url}#type=audio/mp4` : url;
  // With nothing to play, the clip fails on the device and the queue moves on.
  return knownPreviewSource(item) === "none" ? item.url : null;
}

/**
 * MP3 320 gives a speaker that holds 2 MB, as Google's Nest speakers do, close
 * to a minute of a song, where FLAC fills it in 10 to 20 seconds.
 */
const SMALLER: TranscodeRequest = { format: "mp3", kbps: 320 };
/** Lossy formats, which come no bigger than MP3 320 when their rate is unknown. */
const LOSSY_FORMATS = ["mp3", "aac", "opus", "vorbis", "ogg"];

/**
 * The song as MP3 320, for a device whose songs would come through an
 * address that stalls. Undefined when the original is no bigger, or already
 * converts.
 */
export function castSmallerUrl(item: PlayerTrack): string | undefined {
  if (!item.streamPath || item.isPreview || castConversion(item)) {
    return undefined;
  }
  const format = item.audioFormat?.toLowerCase() ?? "";
  const small = item.bitrateKbps
    ? item.bitrateKbps <= SMALLER.kbps
    : LOSSY_FORMATS.includes(format);
  if (small) return undefined;
  const converted = conversionStreamUrl(item.streamPath, SMALLER);
  return converted ? `${converted}#type=audio/mpeg` : undefined;
}

/**
 * An address on Aurral Connect, which carries every request between the
 * server and aurral.dev over one connection, where a long song can stall.
 */
export function onAurralConnect(url: string): boolean {
  return /(^|\.)aurral\.dev(:\d+)?$/i.test(hostOf(url));
}

/** What the engine holds at most on iOS. Android's holds fewer. */
const CAST_QUEUE_SIZE = 50;
const CAST_QUEUE_AHEAD = 40;

/** Under `repeats`, a window of a long queue runs on into its start. */
export function castWindow(
  queue: PlayerTrack[],
  index: number,
  repeats: boolean,
): PlayerTrack[] {
  if (index < 0) return [];
  if (queue.length <= CAST_QUEUE_SIZE) return queue;
  const end = index + CAST_QUEUE_AHEAD;
  return [
    ...queue.slice(Math.max(0, end - CAST_QUEUE_SIZE), end),
    ...(repeats ? queue.slice(0, Math.max(0, end - queue.length)) : []),
  ];
}

/**
 * False over the in-app Tailscale connection, whose address only exists on
 * the phone.
 */
export function castCanReachServer(): boolean {
  return !/^(?:127\.|localhost(?::|$))/.test(hostOf(getServerUrl()));
}
