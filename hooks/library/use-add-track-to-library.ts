import { useCallback } from "react";
import {
  queryOptions,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { cachedJob } from "@/hooks/flow/use-track-job-controls";
import {
  invalidateLibraryIndex,
  invalidateOwnership,
} from "@/hooks/library/library-lists";
import {
  getActiveLibraryDownloads,
  requestTrackDownload,
  type TrackDownloadRequest,
  type TrackDownloadResult,
} from "@/lib/api/library";
import { notifyDone, notifyError } from "@/lib/feedback";
import {
  goneDownloads,
  hasActiveDownloads,
  indexActiveDownloads,
  isSongDownloading,
  onTheirWay,
  songRequestKey,
  withActiveSong,
  withLandingSongs,
  withSongsNotedSince,
  type ActiveDownloadIndex,
  type ActiveDownloads,
  type SongDownloadState,
} from "@/lib/library-downloads";
import { useIsOffline } from "@/lib/offline/network";
import { activityKeys, flowKeys, libraryKeys } from "@/lib/query-keys";
import type { FlowJob } from "@/lib/types/flow";

type AddTrack = {
  /** What the request is sent under: a flow or playlist job's id, else a song's. */
  requestKey: string;
  track: TrackDownloadRequest;
};

/** As often as the web asks. */
const ACTIVE_POLL_MS = 5_000;

/**
 * How long a download that left Aurral's list still shows on its way, for the
 * scan that brings a finished one into the Library. One that hasn't landed by
 * then is taken to have failed, and its row offers it again.
 */
const LANDING_MS = 15_000;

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

// A song can land before the scan that indexes it, so its reads are asked
// again once that scan reports.
let ownershipStaleUntilScan = false;

/** After a Library scan, for songs that landed just before it. */
export function rereadOwnershipAfterScan(queryClient: QueryClient) {
  if (!ownershipStaleUntilScan) return;
  ownershipStaleUntilScan = false;
  void invalidateOwnership(queryClient);
}

function activeDownloadsOptions(queryClient: QueryClient) {
  return queryOptions({
    queryKey: libraryKeys.activeDownloads(),
    queryFn: async (): Promise<ActiveDownloads> => {
      const key = libraryKeys.activeDownloads();
      const before = queryClient.getQueryData<ActiveDownloads>(key);
      const answer = await getActiveLibraryDownloads();
      const current = queryClient.getQueryData<ActiveDownloads>(key);
      const after = withSongsNotedSince(answer, before, current);
      const now = Date.now();
      const waiting = current?.landing ?? [];
      const landing = waiting.filter(({ until }) => until > now);
      const gone = goneDownloads(before, after);
      if (gone) {
        // Finished or failed; only a new read of the Library says which. The
        // scan that follows refreshes the Library index too, unless the
        // socket is down.
        ownershipStaleUntilScan = true;
        void invalidateLibraryIndex(queryClient);
        void invalidateOwnership(queryClient);
        landing.push({ ...gone, until: now + LANDING_MS });
      }
      if (landing.length < waiting.length) {
        // The scan's report never reaches a phone whose live connection is
        // down, so the Library is read again before a wait ends.
        await Promise.all([
          invalidateLibraryIndex(queryClient),
          invalidateOwnership(queryClient),
        ]);
      }
      return landing.length > 0 ? { ...after, landing } : after;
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
 * Polls the Library's downloads every few seconds while any are queued,
 * running or waiting to land, so a row can show its song on the way. Mounted once, for the app:
 * each row's own read would set its own timer.
 */
export function useActiveDownloadsPoll() {
  const queryClient = useQueryClient();
  const canAdd = useCanAddSongs();
  useQuery({
    ...activeDownloadsOptions(queryClient),
    enabled: canAdd,
    refetchInterval: ({ state: { data } }) =>
      hasActiveDownloads(data) || !!data?.landing?.length
        ? ACTIVE_POLL_MS
        : false,
    // The layout that polls shows none of it.
    notifyOnChangeProps: [],
  });
}

// Built once per read, however many rows look a song up in it.
const indexes = new WeakMap<ActiveDownloads, ActiveDownloadIndex>();
function cachedIndex(active: ActiveDownloads) {
  let index = indexes.get(active);
  if (!index) {
    index = indexActiveDownloads(onTheirWay(active));
    indexes.set(active, index);
  }
  return index;
}

/**
 * Reads the app's downloads poll through `select`, for a row or a screen that
 * looks its songs up in it. A song counts while Aurral lists it, and while it
 * waits to land.
 */
export function useActiveDownloads<T>(
  select: (index: ActiveDownloadIndex) => T,
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  return useQuery({
    ...activeDownloadsOptions(queryClient),
    enabled,
    select: (active) => select(cachedIndex(active)),
  });
}

export type TrackRequestOutcome = AddTrack & { result: TrackDownloadResult };

const isQueued = ({ result }: TrackRequestOutcome) => !!result.queued;
const isOwned = ({ result }: TrackRequestOutcome) =>
  !result.queued && !!(result.alreadyOwned || result.reused);

/**
 * Shows songs the server accepted as on their way at once, before any read
 * says so: a queued one as downloading, which starts the downloads poll, and
 * one the Library has or a file it reused as waiting to land. Each song once,
 * however often it's noted.
 */
export function noteTrackRequests(
  queryClient: QueryClient,
  outcomes: readonly TrackRequestOutcome[],
) {
  const queued = outcomes.filter(isQueued);
  const owned = outcomes.filter(isOwned);
  if (queued.length === 0 && owned.length === 0) return;
  queryClient.setQueryData<ActiveDownloads>(
    libraryKeys.activeDownloads(),
    (active) => {
      const listed = queued.reduce<ActiveDownloads | undefined>(
        (list, { track }) => withActiveSong(list, track),
        active,
      );
      return owned.length > 0
        ? withLandingSongs(
            listed,
            owned.map(({ track }) => track),
            Date.now() + LANDING_MS,
          )
        : listed;
    },
  );
}

/**
 * Brings the caches up to date after song requests the server accepted:
 * Activity lists them, each shows on its way at once, a queued one is read
 * again from the server, and a song the Library already had is reread as
 * owned.
 */
export async function afterTrackRequests(
  queryClient: QueryClient,
  outcomes: readonly TrackRequestOutcome[],
) {
  if (outcomes.length === 0) return;
  noteTrackRequests(queryClient, outcomes);
  void queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
  if (outcomes.some(isQueued)) {
    void queryClient.invalidateQueries({
      queryKey: libraryKeys.activeDownloads(),
    });
    // An album with nothing on its way isn't polled, so its page wouldn't
    // show the song's download.
    void queryClient.invalidateQueries({
      queryKey: libraryKeys.downloadStatusesAll(),
    });
  }
  const owned = outcomes.filter(isOwned);
  if (owned.length > 0) {
    // A moved file is indexed by the scan that follows.
    if (owned.some(({ result }) => result.reused)) {
      ownershipStaleUntilScan = true;
    }
    void invalidateOwnership(queryClient, { jobs: false });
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
      notifyDone(resultTitle(track.trackName, result));
      await afterTrackRequests(queryClient, [{ requestKey, track, result }]);
    },
    onError: (error, { track }) =>
      notifyError(`Couldn't add ${track.trackName} to your Library`, error),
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
  const canAdd = useCanAddSongs();
  const { add: addTrack, isSending } = useAddTrackToLibrary();
  const key = requestKey ?? (request ? songRequestKey(request) : "");
  const { data: downloading = false } = useActiveDownloads(
    (index) =>
      !!request &&
      ((!!albumMbid && index.albums.has(albumMbid)) ||
        isSongDownloading(index, request)),
    canAdd && !!request,
  );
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
