import { queryOptions, useQuery } from "@tanstack/react-query";
import { hasActiveAurralStatus } from "@/lib/album-status";
import { getDownloadStatuses } from "@/lib/api/library";
import { managedAlbumId } from "@/lib/library-read";
import { libraryKeys } from "@/lib/query-keys";
import type { Album, DownloadStatusMap } from "@/lib/types/library";

const POLL_MS = 15_000;

/**
 * The statuses of some Library albums, one read for each set whichever
 * screen asks, so a change made on one screen reaches the rest.
 */
export function downloadStatusesQuery(albumIds: readonly string[]) {
  const ids = [...albumIds].sort();
  return queryOptions<DownloadStatusMap>({
    queryKey: libraryKeys.downloadStatuses(ids.join(",")),
    queryFn: () => getDownloadStatuses(ids),
  });
}

function isIncomplete(album: Album) {
  return (
    album.statistics.percentOfTracks < 100 && album.statistics.sizeOnDisk === 0
  );
}

/** The map is keyed by Library album id; read it with albumDownloadStatus. */
export function useDownloadStatuses(
  albums: Album[] | undefined,
  pollMs = POLL_MS,
) {
  const albumIds = (albums ?? [])
    .filter(isIncomplete)
    .map((album) => managedAlbumId(album))
    .filter((id): id is string => !!id);

  return useQuery({
    ...downloadStatusesQuery(albumIds),
    enabled: albumIds.length > 0,
    refetchInterval: (query) =>
      hasActiveAurralStatus(query.state.data) ? pollMs : false,
    refetchIntervalInBackground: false,
  });
}
