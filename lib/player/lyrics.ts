import { libraryIdsOf, type PlayerTrack } from "@/lib/player/track-item";
import type { LyricLine, LyricsLookup } from "@/lib/types/lyrics";

/**
 * What GET /lyrics is asked for a track. Null for a clip: it is a cut of the
 * song, so synced lines would land at the wrong times. Without the Library
 * pair, Aurral never opens the file and asks only LRCLIB.
 */
export function lyricsLookupFor(
  track: Pick<
    PlayerTrack,
    | "streamPath"
    | "isPreview"
    | "isClip"
    | "artist"
    | "title"
    | "album"
    | "librarySong"
  >,
): LyricsLookup | null {
  if (track.isPreview ? track.isClip : !track.streamPath) return null;
  if (!track.artist || !track.title) return null;
  return {
    artist: track.artist,
    title: track.title,
    ...(track.album && { album: track.album }),
    ...(libraryIdsOf(track.streamPath) ?? track.librarySong),
  };
}

/** The synced line sung at `positionMs`, or -1 before the first one. */
export function activeLineIndex(
  lines: readonly LyricLine[],
  positionMs: number,
): number {
  for (let index = lines.length - 1; index >= 0; index--) {
    if ((lines[index].start ?? 0) <= positionMs) return index;
  }
  return -1;
}
