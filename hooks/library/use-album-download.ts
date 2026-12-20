import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router/react-navigation";
import { albumDownload, type SongPlaces } from "@/lib/album-download";
import { isActiveAurralStatus } from "@/lib/album-status";
import { getActivityPage } from "@/lib/api/activity";
import { managedAlbumId } from "@/lib/library-read";
import { activityKeys } from "@/lib/query-keys";
import type { Album, DownloadStatusEntry } from "@/lib/types/library";

/** Keeps the chip in step with the song rows' spinners. */
export const ALBUM_DOWNLOAD_POLL_MS = 5_000;

/** Aurral can't filter its queue by album, so this reads well past a page. */
const QUEUE_LIMIT = 100;

/**
 * Why a download lists no songs. `unreached`: the queue is longer than was
 * read. `loading` includes a queue still a moment behind the album's status.
 */
export type AlbumSongsStatus = "loading" | "failed" | "unreached";

/**
 * An album page's live download: its stage, and each song Activity lists for
 * it. `entry` is the album's own download status, which says when to look, and
 * `places` is where the page lists each song.
 */
export function useAlbumDownload(
  album: Album | null | undefined,
  entry: DownloadStatusEntry | undefined,
  places: SongPlaces,
) {
  const isFocused = useIsFocused();
  const albumId = album ? managedAlbumId(album) : undefined;
  const queue = useQuery({
    queryKey: activityKeys.downloads(),
    queryFn: () => getActivityPage({ view: "queue", limit: QUEUE_LIMIT }),
    enabled: !!albumId && isActiveAurralStatus(entry?.status),
    staleTime: ALBUM_DOWNLOAD_POLL_MS,
    refetchInterval: isFocused ? ALBUM_DOWNLOAD_POLL_MS : false,
    refetchIntervalInBackground: false,
  });

  const { data, refetch } = queue;
  const download = useMemo(
    () => (albumId ? albumDownload(entry, data, albumId, places) : null),
    [entry, data, albumId, places],
  );

  // The status and the queue are polled apart, so a song that finished would
  // still be listed as downloading until the queue's turn.
  const songsLeft = download?.songsLeft;
  useEffect(() => {
    if (songsLeft) void refetch({ cancelRefetch: false });
  }, [songsLeft, refetch]);

  const songsStatus: AlbumSongsStatus = queue.isError
    ? "failed"
    : data && data.total > data.items.length
      ? "unreached"
      : "loading";
  return { download, songsStatus };
}
