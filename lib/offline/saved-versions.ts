import { buildAuthenticatedUrl } from "@/lib/api/client";
import { getFlowStreamPath } from "@/lib/api/flow";
import { flacCopyUrl, transcodedUrl } from "@/lib/api/transcoding";
import { fileName } from "@/lib/offline/download";
import {
  mapFiles,
  type FileSource,
  type FileVersion,
  type SavedFile,
  type SavedItem,
  type StoredFile,
} from "@/lib/offline/saved-record";
import { audioFormatLabel } from "@/lib/player/audio-format";
import { getPlaybackSettings } from "@/lib/player/playback-settings";
import type { SavedTrack } from "@/lib/player/saved-queue";
import {
  needsFlacCopy,
  saveTranscodeFor,
  TRANSCODE_OUTPUT,
  transcodeKey,
  type TranscodeProfile,
} from "@/lib/player/transcoding";
import type { FlowJob } from "@/lib/types/flow";
import type { Track } from "@/lib/types/library";

/**
 * The files a save brings, and which copy of each the phone keeps: the
 * original, Aurral's FLAC copy of one the phone can't decode, or a conversion
 * at the Offline Saves quality.
 */

/**
 * A record from before files kept their source takes it from the save that
 * holds the file.
 */
export function withSources(
  items: SavedItem[],
  files: Record<string, StoredFile>,
): Record<string, SavedFile> {
  const sources = new Map<string, FileSource>();
  for (const item of items) {
    for (const [id, file] of Object.entries(filesOf(item))) {
      if (!sources.has(id)) sources.set(id, file.source);
    }
  }
  const result: Record<string, SavedFile> = {};
  for (const [id, file] of Object.entries(files)) {
    const source = file.source ??
      sources.get(id) ?? {
        name: file.name,
        bytes: file.expectedBytes,
        format: null,
        kbps: null,
      };
    result[id] = { ...file, source };
  }
  return result;
}

/**
 * Android saved ALAC originals, which it can't play, before it saved Aurral's
 * FLAC copy. Each is saved again, and reconcile deletes the original.
 */
export function withFlacCopies(
  files: Record<string, SavedFile>,
): Record<string, SavedFile> {
  return mapFiles(files, (file, id) =>
    file.flacCopy || file.transcode || !needsFlacCopy(file.source.format)
      ? file
      : {
          ...withVersion(file, flacCopyVersion(id)),
          bytes: null,
          failed: false,
        },
  );
}

function filesOf(item: SavedItem): Record<string, SavedFile> {
  if (item.kind === "album") return albumFiles(item.tracks);
  if (item.kind === "playlist") return jobFiles(item.jobs);
  return { [item.track.id]: songFile(item.track) };
}

export function albumFiles(tracks: Track[]): Record<string, SavedFile> {
  const files: Record<string, SavedFile> = {};
  for (const track of tracks) {
    if (!track.streamPath) continue;
    files[track.id] = newFile(track.id, track.streamPath, {
      extension: track.streamFormat,
      format: track.quality,
      bytes: track.size,
      kbps: track.bitrateKbps,
    });
  }
  return files;
}

export function jobFiles(jobs: FlowJob[]): Record<string, SavedFile> {
  const files: Record<string, SavedFile> = {};
  for (const job of jobs) {
    files[job.id] = newFile(job.id, getFlowStreamPath(job.id), {
      extension: job.streamFormat,
      format: job.qualityFormat,
      kbps: job.qualityBitrateKbps,
    });
  }
  return files;
}

export function songFile(track: SavedTrack): SavedFile {
  return newFile(track.id, track.streamPath, {
    format: track.audioFormat,
    kbps: track.bitrateKbps,
  });
}

/** `format` is a scanner's codec name or a label the player gave. */
function newFile(
  id: string,
  streamPath: string,
  original: {
    extension?: string | null;
    format?: string | null;
    bytes?: number;
    kbps?: number | null;
  },
): SavedFile {
  const { extension, format, bytes = 0, kbps } = original;
  const source: FileSource = {
    name: fileName(id, extension, format),
    bytes: bytes > 0 ? bytes : 0,
    format: audioFormatLabel(format, extension),
    kbps: kbps && kbps > 0 ? kbps : null,
  };
  // Settled again when its download starts, as Offline Saves may change.
  const version = versionFor(id, source, offlineQuality());
  return { streamPath, source, bytes: null, failed: false, ...version };
}

function offlineQuality(): TranscodeProfile {
  return getPlaybackSettings().transcoding.offline;
}

/** The copy of a file that this quality keeps. */
function versionFor(
  id: string,
  source: FileSource,
  quality: TranscodeProfile,
): FileVersion {
  const transcode = saveTranscodeFor(quality, {
    audioFormat: source.format,
    bitrateKbps: source.kbps,
  });
  if (transcode) {
    return {
      name: fileName(
        `${id}_${transcodeKey(transcode)}`,
        TRANSCODE_OUTPUT[transcode.format].extension,
        null,
      ),
      expectedBytes: 0,
      transcode,
    };
  }
  if (needsFlacCopy(source.format)) return flacCopyVersion(id);
  return { name: source.name, expectedBytes: source.bytes };
}

/** The original's size says nothing about the copy's. */
function flacCopyVersion(id: string): FileVersion {
  return { name: fileName(id, "flac", null), expectedBytes: 0, flacCopy: true };
}

/**
 * The copy of a file that Offline Saves keeps now. Where it goes is settled
 * when its download starts.
 */
export function wantedVersion(id: string, file: SavedFile): FileVersion {
  return versionFor(id, file.source, offlineQuality());
}

/** The file as it is in `version`, not saved again. */
export function withVersion(file: SavedFile, version: FileVersion): SavedFile {
  const {
    flacCopy: _flacCopy,
    transcode: _transcode,
    volume: _volume,
    ...rest
  } = withoutResave(file);
  return {
    ...rest,
    name: version.name,
    expectedBytes: version.expectedBytes,
    ...(version.flacCopy ? { flacCopy: true } : {}),
    ...(version.transcode ? { transcode: version.transcode } : {}),
    ...(version.volume ? { volume: version.volume } : {}),
  };
}

export function withoutResave(file: SavedFile): SavedFile {
  const { resave: _resave, ...rest } = file;
  return rest;
}

export function urlFor(
  streamPath: string,
  version: FileVersion,
): string | null {
  if (version.transcode) return transcodedUrl(streamPath, version.transcode);
  return version.flacCopy
    ? flacCopyUrl(streamPath)
    : buildAuthenticatedUrl(streamPath);
}
