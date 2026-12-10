import { useCallback } from "react";
import {
  queryOptions,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { cachedJob } from "@/hooks/flow/use-track-job-controls";
import { invalidateLibraryIndex } from "@/hooks/library/library-lists";
import { ApiError } from "@/lib/api/client";
import {
  getActiveLibraryDownloads,
  requestTrackDownload,
  type ActiveLibraryDownloads,
  type TrackDownloadRequest,
  type TrackDownloadResult,
} from "@/lib/api/library";
import {
  downloadsFinished,
  hasActiveDownloads,
  indexActiveDownloads,
  isSongDownloading,
  songRequestKey,
  withActiveSong,
  type ActiveDownloadIndex,
  type SongDownloadState,
} from "@/lib/library-downloads";
import { useIsOffline } from "@/lib/offline/network";
import {
  activityKeys,
  discoverKeys,
  flowKeys,
  libraryKeys,
  searchKeys,
} from "@/lib/query-keys";
import type { FlowJob } from "@/lib/types/flow";

type AddTrack = {
  /** What the request is sent under: a flow or playlist job's id, else a song's. */
  requestKey: string;
  track: TrackDownloadRequest;
};

/** As often as the web asks. */
const ACTIVE_POLL_MS = 5_000;

/** Android shows only a toast's title, so the song goes there. */
function resultTitle(trackName: string, result: TrackDownloadResult) {
  if (result.alreadyOwned) return `${trackName} is in your Library`;
  if (result.queued) return `Adding ${trackName} to your Library`;
  return `Added ${trackName} to your Library`;
}

/**
 * The server counts a moved file as owned only once its scan finishes, about
 * a second later, and no playlist push follows. A refetch now, or one already
 * running, would offer Add to Library again.
 */
async function markJobOwned(queryClient: QueryClient, jobId: string) {
  // A song added from search or an album page is no job; nothing to cancel.
  if (!cachedJob(queryClient, jobId)) return;
  await queryClient.cancelQueries({ queryKey: flowKeys.jobsAll() });
  queryClient.setQueriesData<FlowJob[]>(
    { queryKey: flowKeys.jobsAll() },
    (jobs) =>
      jobs?.map((job) =>
        job.id === jobId ? { ...job, libraryOwned: true } : job,
      ),
  );
}

/**
 * Rereads what tells a row its song is in the Library, beyond the Library
 * index a scan refreshes: search's catalog and Library songs, the charts
 * (kept for half an hour otherwise), and playlist tracks. A job just marked
 * owned keeps its mark until the scan.
 */
function rereadOwnership(queryClient: QueryClient, { jobs = true } = {}) {
  const keys: QueryKey[] = [
    searchKeys.catalogAll(),
    searchKeys.librarySearchAll(),
    // The genre charts too, which sit under this key.
    discoverKeys.trending(),
  ];
  if (jobs) keys.push(flowKeys.jobsAll());
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

// A song can land before the scan that indexes it, so its reads are asked
// again once that scan reports.
let ownershipStaleUntilScan = false;

/** After a Library scan, for songs that landed just before it. */
export function rereadOwnershipAfterScan(queryClient: QueryClient) {
  if (!ownershipStaleUntilScan) return;
  ownershipStaleUntilScan = false;
  rereadOwnership(queryClient);
}

function activeDownloadsOptions(queryClient: QueryClient) {
  return queryOptions({
    queryKey: libraryKeys.activeDownloads(),
    queryFn: async () => {
      const before = queryClient.getQueryData<ActiveLibraryDownloads>(
        libraryKeys.activeDownloads(),
      );
      const after = await getActiveLibraryDownloads();
      // Gone from the list means finished or failed; only a new read of the
      // Library says which. The scan that follows refreshes the Library index
      // too, unless the socket is down.
      if (downloadsFinished(before, after)) {
        ownershipStaleUntilScan = true;
        void invalidateLibraryIndex(queryClient);
        rereadOwnership(queryClient);
      }
      return after;
    },
    staleTime: ACTIVE_POLL_MS,
  });
}

/**
 * Whether rows offer Add to Library: with the permission, and online, where
 * the request can reach the server.
 */
export function useCanAddSongs() {
  const offline = useIsOffline();
  return useHasPermission()("addAlbum") && !offline;
}

/**
 * Polls the Library's downloads every few seconds while any are queued or
 * running, so a row can show its song on the way. Mounted once, for the app:
 * each row's own read would set its own timer.
 */
export function useActiveDownloadsPoll() {
  const queryClient = useQueryClient();
  const canAdd = useCanAddSongs();
  useQuery({
    ...activeDownloadsOptions(queryClient),
    enabled: canAdd,
    refetchInterval: (query) =>
      hasActiveDownloads(query.state.data) ? ACTIVE_POLL_MS : false,
    // The layout that polls shows none of it.
    notifyOnChangeProps: [],
  });
}

// Built once per read, however many rows look a song up in it.
const indexes = new WeakMap<ActiveLibraryDownloads, ActiveDownloadIndex>();
function cachedIndex(active: ActiveLibraryDownloads) {
  let index = indexes.get(active);
  if (!index) {
    index = indexActiveDownloads(active);
    indexes.set(active, index);
  }
  return index;
}

export type TrackRequestOutcome = AddTrack & { result: TrackDownloadResult };

/**
 * Brings the caches up to date after song requests the server accepted:
 * Activity lists them, a queued song shows as downloading at once and starts
 * the downloads poll, and a song the Library already had is reread as owned.
 */
export async function afterTrackRequests(
  queryClient: QueryClient,
  outcomes: readonly TrackRequestOutcome[],
) {
  if (outcomes.length === 0) return;
  void queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
  const queued = outcomes.filter(({ result }) => result.queued);
  if (queued.length > 0) {
    // Listed as downloading now, not only once the next read says so.
    queryClient.setQueryData<ActiveLibraryDownloads>(
      libraryKeys.activeDownloads(),
      (active) =>
        queued.reduce<ActiveLibraryDownloads | undefined>(
          (list, { track }) => withActiveSong(list, track),
          active,
        ),
    );
    void queryClient.invalidateQueries({
      queryKey: libraryKeys.activeDownloads(),
    });
  }
  const owned = outcomes.filter(
    ({ result }) => !result.queued && (result.alreadyOwned || result.reused),
  );
  if (owned.length > 0) {
    // A moved file is indexed by the scan that follows.
    if (owned.some(({ result }) => result.reused)) {
      ownershipStaleUntilScan = true;
    }
    rereadOwnership(queryClient, { jobs: false });
    await Promise.all(
      owned.map(({ requestKey }) => markJobOwned(queryClient, requestKey)),
    );
  }
}

/** Each result is toasted, even once the menu's screen has closed. */
export function useAddTrackToLibrary() {
  const queryClient = useQueryClient();
  const hasPermission = useHasPermission();
  const sending = useMutationState({
    filters: { mutationKey: libraryKeys.addTrack(), status: "pending" },
    select: (mutation) => (mutation.state.variables as AddTrack).requestKey,
  });
  // Hook-level callbacks, because React Query drops mutate()'s own once the
  // caller unmounts.
  const { mutate } = useMutation({
    mutationKey: libraryKeys.addTrack(),
    mutationFn: ({ track }: AddTrack) => requestTrackDownload(track),
    onSuccess: async (result, { requestKey, track }) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Burnt.toast({
        title: resultTitle(track.trackName, result),
        preset: "done",
      });
      await afterTrackRequests(queryClient, [{ requestKey, track, result }]);
    },
    onError: (error, { track }) => {
      Burnt.toast({
        title: `Couldn't add ${track.trackName} to your Library`,
        message: error instanceof ApiError ? error.message : undefined,
        preset: "error",
      });
    },
  });

  const add = useCallback(
    (requestKey: string, track: TrackDownloadRequest) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      mutate({ requestKey, track });
    },
    [mutate],
  );
  const isSending = useCallback(
    (requestKey: string) => sending.includes(requestKey),
    [sending],
  );
  // Read from the cache, not subscribed to it: a screen that adds from here
  // renders again as the add settles.
  const loadedJob = useCallback(
    (jobId: string) => cachedJob(queryClient, jobId),
    [queryClient],
  );

  return { canAdd: hasPermission("addAlbum"), add, isSending, loadedJob };
}

type SongAddOptions = {
  /** Sent under this key instead of the song's own, such as a job's id. */
  requestKey?: string;
  /** A release group whose whole-album download brings this song too. */
  albumMbid?: string | null;
};

/**
 * One song a row offers to add: whether it's being sent or downloading, and
 * the add itself. Null `request` for a song that can't be asked for.
 */
export function useSongAdd(
  request: TrackDownloadRequest | null,
  { requestKey, albumMbid }: SongAddOptions = {},
) {
  const queryClient = useQueryClient();
  const canAdd = useCanAddSongs();
  const { add: addTrack, isSending } = useAddTrackToLibrary();
  const key = requestKey ?? (request ? songRequestKey(request) : "");
  const { data: downloading = false } = useQuery({
    ...activeDownloadsOptions(queryClient),
    enabled: canAdd && !!request,
    select: (active) => {
      if (!request) return false;
      const index = cachedIndex(active);
      return (
        (!!albumMbid && index.albums.has(albumMbid)) ||
        isSongDownloading(index, request)
      );
    },
  });
  const state: SongDownloadState = !request
    ? "idle"
    : isSending(key)
      ? "sending"
      : downloading
        ? "downloading"
        : "idle";
  const add = useCallback(() => {
    if (request) addTrack(key, request);
  }, [addTrack, key, request]);

  return { canAdd: canAdd && !!request, state, add };
}
