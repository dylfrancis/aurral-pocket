import { queryOptions, useQuery } from "@tanstack/react-query";
import { hasActiveAurralStatus } from "@/lib/album-status";
import { ApiError } from "@/lib/api/client";
import { getAlbumDownloadStatus, getDownloadStatuses } from "@/lib/api/library";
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

/**
 * One album's status, which also says whether this account may stop its
 * download. Cached as a map like the others, so a status written to all of
 * them reaches it.
 */
function albumDownloadStatusQuery(albumId: string) {
  return queryOptions<DownloadStatusMap>({
    queryKey: libraryKeys.albumDownloadStatus(albumId),
    queryFn: async () => {
      try {
        return { [albumId]: await getAlbumDownloadStatus(albumId) };
      } catch (error) {
        // Gone from the Library, or no longer Aurral's to manage.
        if (
          error instanceof ApiError &&
          (error.status === 404 || error.status === 409)
        ) {
          return {};
        }
        throw error;
      }
    },
  });
}

/** An album page's own status. Undefined until Aurral answers one. */
export function useAlbumDownloadStatus(
  album: Album | null | undefined,
  pollMs = POLL_MS,
) {
  const albumId =
    album && isIncomplete(album) ? managedAlbumId(album) : undefined;
  const { data } = useQuery({
    ...albumDownloadStatusQuery(albumId ?? ""),
    enabled: !!albumId,
    refetchInterval: (query) =>
      hasActiveAurralStatus(query.state.data) ? pollMs : false,
    refetchIntervalInBackground: false,
  });
  return albumId ? data?.[albumId] : undefined;
}
