/**
 * The head of a track: the file's first bytes, as far as its first seconds of
 * audio. The player starts from it at once and streams the rest.
 */

const HEAD_SECONDS = 10;
/** Room for tags and a cover where the file doesn't say where its audio starts. */
const UNKNOWN_START_BYTES = 2_000_000;
/** CD quality, for a track whose length Aurral doesn't know. */
const FALLBACK_BYTES_PER_SECOND = 176_400;
/** Past this the cover outweighs the music, and the head isn't worth its room. */
const MAX_HEAD_BYTES = 32_000_000;
const FIRST_READ_BYTES = 256 * 1024;
/** Read past a header's end, to find the next one without asking again. */
const READ_ON_BYTES = 64 * 1024;
const MAX_READS = 12;

/**
 * Where the audio starts: its offset, or how much of the file it takes to
 * tell. "unknown" in a format not read here, and "late" when the player needs
 * the file's end before it can start, where a head is no help.
 */
type AudioStart = { at: number } | { needs: number } | "unknown" | "late";

function textAt(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function uint32At(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset).getUint32(offset);
}

function audioStart(bytes: Uint8Array): AudioStart {
  if (bytes.length < 12) return { needs: 12 };
  if (textAt(bytes, 0).startsWith("ID3")) {
    const tag = bytes.subarray(6, 10);
    const size = (tag[0] << 21) | (tag[1] << 14) | (tag[2] << 7) | tag[3];
    const end = 10 + size + (bytes[5] & 0x10 ? 10 : 0);
    if (bytes.length < end + 4) return { needs: end + 4 };
    return textAt(bytes, end) === "fLaC" ? flacStart(bytes, end) : { at: end };
  }
  if (textAt(bytes, 0) === "fLaC") return flacStart(bytes, 0);
  if (textAt(bytes, 4) === "ftyp") return mp4Start(bytes);
  return "unknown";
}

/** After the last metadata block. Each says its length, the cover's included. */
function flacStart(bytes: Uint8Array, from: number): AudioStart {
  let offset = from + 4;
  while (offset + 4 <= bytes.length) {
    const header = uint32At(bytes, offset);
    offset += 4 + (header & 0xffffff);
    if (header >>> 31) return { at: offset };
  }
  return { needs: offset + 4 };
}

/** Inside `mdat`, which has to follow `moov`, the index of the whole file. */
function mp4Start(bytes: Uint8Array): AudioStart {
  let offset = 0;
  let indexed = false;
  while (offset + 16 <= bytes.length) {
    const short = uint32At(bytes, offset);
    const type = textAt(bytes, offset + 4);
    const size =
      short === 1
        ? uint32At(bytes, offset + 8) * 2 ** 32 + uint32At(bytes, offset + 12)
        : short;
    if (type === "mdat") {
      return indexed ? { at: offset + (short === 1 ? 16 : 8) } : "late";
    }
    if (size < 8) return "unknown";
    indexed ||= type === "moov";
    offset += size;
  }
  return { needs: offset + 16 };
}

/**
 * How many bytes the head takes, or how many to read before it can be told.
 * Null for a file a head is no help with.
 */
function headBytes(
  bytes: Uint8Array,
  totalBytes: number,
  durationSeconds: number,
): { take: number } | { needs: number } | null {
  const start = audioStart(bytes);
  if (start === "late") return null;
  if (start !== "unknown" && "needs" in start) {
    // The whole file, and it still doesn't say: cut short or damaged.
    return start.needs > totalBytes ? null : start;
  }
  const audioAt = start === "unknown" ? 0 : start.at;
  const perSecond =
    durationSeconds > 0
      ? (totalBytes - audioAt) / durationSeconds
      : FALLBACK_BYTES_PER_SECOND;
  const take =
    audioAt +
    Math.ceil(perSecond * HEAD_SECONDS) +
    (start === "unknown" ? UNKNOWN_START_BYTES : 0);
  return { take: Math.min(take, totalBytes) };
}

export type HeadRead = { bytes: Uint8Array; totalBytes: number };

/**
 * Reads a track's head through `read`, which gives the file's bytes from one
 * offset up to another, fewer at its end. Null when the file has no head worth
 * keeping, or `read` gave up.
 */
export async function readHead(
  read: (from: number, to: number) => Promise<HeadRead | null>,
  durationSeconds: number,
): Promise<HeadRead | null> {
  let held = new Uint8Array(0);
  let upTo = FIRST_READ_BYTES;
  for (let reads = 0; reads < MAX_READS; reads++) {
    const part = await read(held.length, upTo);
    if (!part || part.bytes.length === 0) return null;
    const { totalBytes } = part;
    const joined = new Uint8Array(held.length + part.bytes.length);
    joined.set(held);
    joined.set(part.bytes, held.length);
    held = joined;

    const size = headBytes(held, totalBytes, durationSeconds);
    if (!size) return null;
    const wanted = "take" in size ? size.take : size.needs;
    if (wanted > MAX_HEAD_BYTES) return null;
    if ("take" in size && wanted <= held.length) {
      return { bytes: held.slice(0, wanted), totalBytes };
    }
    upTo = Math.min(
      "take" in size ? wanted : wanted + READ_ON_BYTES,
      totalBytes,
    );
  }
  return null;
}

/** The extension the bytes call for, as a copy's isn't its original's. */
export function headExtension(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (textAt(bytes, 0) === "fLaC") return "flac";
  return textAt(bytes, 4) === "ftyp" ? "m4a" : null;
}
