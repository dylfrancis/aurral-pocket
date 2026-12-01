import { Directory, File, Paths } from "expo-file-system";
import { deleteQuietly, fileName } from "@/lib/offline/download";
import type { LyricLine, Lyrics } from "@/lib/types/lyrics";

/**
 * Lyrics kept with saved songs, one JSON file per track, so a saved song
 * shows them with no connection. The saved library's record says which
 * tracks have a file here.
 */

function lyricsDirectory(): Directory {
  return new Directory(Paths.document, "saved-offline-lyrics");
}

export function lyricsFileName(trackId: string): string {
  return fileName(trackId, "json", null);
}

function lyricsFile(trackId: string): File {
  return new File(lyricsDirectory(), lyricsFileName(trackId));
}

export async function writeLyricsFile(
  trackId: string,
  lyrics: Lyrics,
): Promise<void> {
  lyricsDirectory().create({ intermediates: true, idempotent: true });
  await lyricsFile(trackId).write(JSON.stringify(lyrics));
}

/** Null when the file is gone or unreadable. */
export async function readLyricsFile(trackId: string): Promise<Lyrics | null> {
  try {
    const file = lyricsFile(trackId);
    if (!file.exists) return null;
    const parsed: unknown = JSON.parse(await file.text());
    return isLyrics(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function lyricsFileExists(trackId: string): boolean {
  try {
    return lyricsFile(trackId).exists;
  } catch {
    return false;
  }
}

export function deleteLyricsFile(trackId: string): void {
  deleteQuietly(lyricsFile(trackId));
}

/** Every lyrics file but those named in `keep`. With no `keep`, the folder. */
export function deleteLyricsFiles(keep?: ReadonlySet<string>): void {
  try {
    const directory = lyricsDirectory();
    if (!directory.exists) return;
    if (!keep) {
      directory.delete();
      return;
    }
    for (const entry of directory.list()) {
      if (entry instanceof File && !keep.has(entry.name)) deleteQuietly(entry);
    }
  } catch {}
}

function isLyrics(value: unknown): value is Lyrics {
  if (typeof value !== "object" || value === null) return false;
  const { synced, lines } = value as Record<string, unknown>;
  return (
    typeof synced === "boolean" &&
    Array.isArray(lines) &&
    lines.length > 0 &&
    lines.every(isLine)
  );
}

function isLine(value: unknown): value is LyricLine {
  if (typeof value !== "object" || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.value === "string" &&
    (line.start === undefined || typeof line.start === "number")
  );
}
