import { fetch } from "expo/fetch";
import {
  buildAuthenticatedUrl,
  customHeadersFor,
  getServerUrl,
} from "@/lib/api/client";
import { fetchServerHealth } from "@/lib/server-health";
import {
  TRANSCODE_FORMATS,
  TRANSCODE_OUTPUT,
  type TranscodeRequest,
} from "@/lib/player/transcoding";

// These are the routes covered by the streamTranscoding app capability.
const STREAM_PATH =
  /^\/(?:library\/(?:file-)?stream\/[^/?#]+\/[^/?#]+|playlists\/stream\/[^/?#]+)$/;

export function flacCopyUrl(streamPath: string): string | null {
  return buildAuthenticatedUrl(streamPath, { format: "flac" });
}

/**
 * Aurral's MP4 copy of a FLAC, or any other file as stored. AVFoundation seeks
 * it exactly, where it guesses a streamed FLAC's seek offsets from the bitrate.
 */
export function mp4CopyUrl(streamPath: string): string | null {
  return buildAuthenticatedUrl(streamPath, { format: "mp4" });
}

export function transcodedUrl(
  streamPath: string,
  { format, kbps }: TranscodeRequest,
): string | null {
  return buildAuthenticatedUrl(streamPath, { format, maxBitRate: kbps });
}

/** A conversion Aurral streams as it makes it, on a route that makes one. */
export function conversionStreamUrl(
  streamPath: string,
  request: TranscodeRequest,
): string | null {
  return STREAM_PATH.test(streamPath)
    ? transcodedUrl(streamPath, request)
    : null;
}

/**
 * The conversion an Aurral stream URL asks for. Undefined for any other
 * source, such as the original, its FLAC copy, a file or a clip.
 */
export function conversionOfUrl(url: string): TranscodeRequest | undefined {
  const api = `${getServerUrl()}/api`;
  if (!url.startsWith(`${api}/`)) return undefined;
  const [path, query = ""] = url.slice(api.length).split("#")[0].split("?");
  if (!STREAM_PATH.test(path)) return undefined;
  const param = (name: string) =>
    new RegExp(`(?:^|&)${name}=([^&]*)`).exec(query)?.[1];
  const asked = param("format");
  const format = TRANSCODE_FORMATS.find((known) => known === asked);
  const kbps = Number(param("maxBitRate"));
  return format && kbps > 0 ? { format, kbps } : undefined;
}

/**
 * Whether a conversion has no audio `seconds` in: Aurral answers a server
 * error to an offset at or past the audio's end, which can come before the
 * length it lists for the track. Throws when no answer comes.
 */
export async function conversionHasEndedBy(
  streamPath: string,
  { format, kbps }: TranscodeRequest,
  seconds: number,
  signal: AbortSignal,
): Promise<boolean> {
  if (!STREAM_PATH.test(streamPath)) return false;
  const stream = buildAuthenticatedUrl(streamPath, {
    format,
    maxBitRate: kbps,
    timeOffset: seconds.toFixed(3),
  });
  if (!stream) return false;
  const audio = await fetch(stream, {
    headers: customHeadersFor(stream),
    redirect: "error",
    signal,
  });
  await audio.body?.cancel().catch(() => {});
  return audio.status >= 500;
}

export async function fetchTranscodedAudio(
  streamPath: string,
  { format, kbps }: TranscodeRequest,
  signal: AbortSignal,
) {
  if (signal.aborted || !STREAM_PATH.test(streamPath)) return null;
  const stream = transcodedUrl(streamPath, { format, kbps });
  if (!stream) return null;
  const isCurrent = () =>
    !signal.aborted && stream === transcodedUrl(streamPath, { format, kbps });

  const health = await fetchServerHealth();
  // An older server silently ignores transcoding parameters.
  if (!isCurrent() || !health.api?.features.includes("streamTranscoding")) {
    return null;
  }

  const audio = await fetch(stream, {
    headers: customHeadersFor(stream),
    redirect: "error",
    signal,
  });
  if (isCurrent() && audio.status === 401) {
    await audio.body?.cancel().catch(() => {});
    // A refused session rather than a failed conversion, for the caller to
    // check the session.
    throw new Error("HTTP 401");
  }
  const contentType = audio.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (
    !isCurrent() ||
    !audio.ok ||
    !TRANSCODE_OUTPUT[format].mime.some((type) => type === contentType)
  ) {
    await audio.body?.cancel();
    return null;
  }
  return audio.body;
}
