import { isActiveAurralStatus } from "@/lib/album-status";
import { formatSongCount } from "@/lib/discover/format";
import {
  historyPlaylistId,
  type ActivityItem,
  type ActivityPage,
} from "@/lib/types/activity";
import type { DownloadStatusEntry } from "@/lib/types/library";

/** `landing` is after every song has downloaded, until the Library has them. */
export type AlbumDownloadStage =
  "queued" | "searching" | "downloading" | "processing" | "landing";

export type AlbumDownload = {
  stage: AlbumDownloadStage;
  /**
   * Null when Aurral hasn't said. How many have finished can't be told: Aurral
   * gives an album's requests one id, so earlier ones would count too.
   */
  songsLeft: number | null;
  /** The songs Activity's queue lists, in album order. */
  songs: ActivityItem[];
};

/** Where the album page lists each of its songs, by `songPlaceKey`. */
export type SongPlaces = ReadonlyMap<string, { disc: number; number: number }>;

export const songPlaceKey = (title: string) => title.trim().toLocaleLowerCase();

const SORTS_LAST = Number.MAX_SAFE_INTEGER;

/** Read from Aurral's label, as on the web. Null for a song not running yet. */
function runningStage(song: ActivityItem): AlbumDownloadStage | null {
  if (song.status !== "processing") return null;
  const label = song.statusLabel ?? "";
  if (/queued/i.test(label)) return null;
  if (/search/i.test(label)) return "searching";
  if (/moving|processing/i.test(label)) return "processing";
  return "downloading";
}

function queuedSongs(
  queue: ActivityPage,
  albumId: string,
  places: SongPlaces,
): ActivityItem[] {
  return queue.items
    .filter(
      (item) =>
        String(item.libraryAlbumId) === albumId &&
        // A flow or playlist can be fetching one of the songs for itself.
        historyPlaylistId(item) === null,
    )
    .flatMap((item) => {
      if (item.kind === "album_download") return item.children ?? [];
      return item.kind === "track_download" ? [item] : [];
    })
    .map((song) => {
      // Aurral numbers a song only in an album's row.
      const place = places.get(songPlaceKey(song.trackName ?? ""));
      return {
        ...song,
        trackNumber: song.trackNumber || place?.number || null,
        discNumber: song.discNumber || place?.disc || null,
      };
    })
    .sort(
      (a, b) =>
        (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
        (a.trackNumber ?? SORTS_LAST) - (b.trackNumber ?? SORTS_LAST),
    );
}

/**
 * An album's download, from its status and Activity's queue. Null when nothing
 * is on its way.
 */
export function albumDownload(
  entry: DownloadStatusEntry | undefined,
  queue: ActivityPage | undefined,
  albumId: string,
  places: SongPlaces,
): AlbumDownload | null {
  if (!entry || !isActiveAurralStatus(entry.status)) return null;
  const { counts } = entry;
  const songsLeft = counts
    ? counts.pending + counts.downloading + counts.cancel_requested
    : null;
  if (counts && counts.done > 0 && songsLeft === 0) {
    return { stage: "landing", songsLeft, songs: [] };
  }

  const songs = queue ? queuedSongs(queue, albumId, places) : [];
  if (songs.length === 0) {
    const stage = entry.status === "queued" ? "queued" : "downloading";
    return { stage, songsLeft, songs };
  }
  const runningStages = new Set(
    songs.map(runningStage).filter((stage) => stage !== null),
  );
  const [onlyStage = "queued"] = runningStages;
  const stage = runningStages.size > 1 ? "downloading" : onlyStage;
  return { stage, songsLeft, songs };
}

export function albumDownloadLabel({
  stage,
  songsLeft,
}: AlbumDownload): string {
  switch (stage) {
    case "queued":
      return "Queued";
    case "searching":
      return songsLeft
        ? `Searching for ${formatSongCount(songsLeft)}`
        : "Searching…";
    case "downloading":
      return songsLeft
        ? `Downloading ${formatSongCount(songsLeft)}`
        : "Downloading…";
    case "processing":
      return "Processing…";
    case "landing":
      return "Adding to Library…";
  }
}
