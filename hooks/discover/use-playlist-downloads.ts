import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import type { TrackDownloadState } from "@/components/discover/BrowseTrackRow";
import type { EditorialTrackItem } from "@/components/discover/EditorialTrackRow";
import {
  afterTrackRequests,
  useActiveDownloads,
  useCanAddSongs,
  type TrackRequestOutcome,
} from "@/hooks/library/use-add-track-to-library";
import {
  requestTrackDownload,
  type TrackDownloadResult,
} from "@/lib/api/library";
import { notifyDone, notifyError } from "@/lib/feedback";
import {
  editorialTrackRequest,
  isSongDownloading,
  songRequestKey,
  type ActiveDownloadIndex,
} from "@/lib/library-downloads";
import { mapWithLimit } from "@/lib/map-with-limit";
import { discoverKeys } from "@/lib/query-keys";
import type { EditorialTrack } from "@/lib/types/search";

const DOWNLOAD_CONCURRENCY = 3;

/**
 * How long a song asked for here keeps its clock once Aurral stops listing it
 * as downloading. Aurral scans the file in after it marks the download done,
 * so the song isn't the Library's at once. One that hasn't landed by then is
 * taken to have failed, and gets its ↓ back.
 */
const LANDING_MS = 15_000;

const NONE: readonly string[] = [];

/**
 * A song asked for from this page: on its way to Aurral, or accepted at `at`.
 * One Aurral didn't queue, already the Library's or a file it reused, never
 * shows in its downloads.
 */
type Asked =
  { state: "sending" } | { state: "requested"; at: number; queued: boolean };

const SENDING: Asked = { state: "sending" };

function accepted(result: TrackDownloadResult): Asked {
  return { state: "requested", at: Date.now(), queued: !!result.queued };
}

function without(asked: Record<string, Asked>, id: string) {
  const rest = { ...asked };
  delete rest[id];
  return rest;
}

/** The request a row's Add to Library sends, so both are one song. */
async function requestDownload(
  track: EditorialTrack,
): Promise<TrackRequestOutcome> {
  const request = editorialTrackRequest(track);
  const result = await requestTrackDownload(request);
  return { requestKey: songRequestKey(request), track: request, result };
}

const formatSongCount = (count: number) =>
  `${count} song${count === 1 ? "" : "s"}`;

/**
 * Asks the server to download a playlist's songs the Library lacks, one at a
 * time from a row's ↓ or all at once. A song Aurral is downloading shows a
 * clock, however it was asked for, and isn't asked for again.
 */
export function usePlaylistDownloads(items: readonly EditorialTrackItem[]) {
  const [asked, setAsked] = useState<Record<string, Asked>>({});
  const mark = (id: string, state: Asked | null) =>
    setAsked((current) =>
      state ? { ...current, [id]: state } : without(current, id),
    );

  const queryClient = useQueryClient();
  const canAdd = useCanAddSongs();
  const selectListed = useCallback(
    (index: ActiveDownloadIndex) =>
      items
        .filter(
          ({ track }) =>
            !track.owned &&
            isSongDownloading(index, editorialTrackRequest(track)),
        )
        .map(({ id }) => id),
    [items],
  );
  const { data: listedIds = NONE, dataUpdatedAt: listReadAt } =
    useActiveDownloads(selectListed, canAdd && items.length > 0);
  const listed = useMemo(() => new Set(listedIds), [listedIds]);

  const singleDownload = useMutation({
    mutationFn: (item: EditorialTrackItem) => requestDownload(item.track),
    onMutate: (item) => mark(item.id, SENDING),
    onSuccess: (outcome, item) => {
      const { result } = outcome;
      void afterTrackRequests(queryClient, [outcome]);
      mark(item.id, accepted(result));
      // Android shows only a toast's title, so the song goes there.
      notifyDone(
        result.alreadyOwned
          ? `${item.track.trackName} is in your Library`
          : `Downloading ${item.track.trackName}`,
      );
    },
    onError: (requestError, item) => {
      mark(item.id, null);
      notifyError("Couldn't download this song", requestError);
    },
  });

  const bulkDownload = useMutation({
    mutationFn: async (missing: EditorialTrackItem[]) => {
      const results = await mapWithLimit(
        missing,
        DOWNLOAD_CONCURRENCY,
        async (item) => {
          mark(item.id, SENDING);
          try {
            const outcome = await requestDownload(item.track);
            mark(item.id, accepted(outcome.result));
            return outcome;
          } catch {
            mark(item.id, null);
            return null;
          }
        },
      );
      const outcomes = results.filter(
        (outcome): outcome is TrackRequestOutcome => outcome !== null,
      );
      return {
        outcomes,
        queued: outcomes.filter(({ result }) => !result.alreadyOwned).length,
        failed: results.length - outcomes.length,
      };
    },
    onSuccess: ({ outcomes, queued, failed }) => {
      void afterTrackRequests(queryClient, outcomes);
      // Android shows only a toast's title, so the counts go there.
      if (failed === 0) {
        notifyDone(
          queued > 0
            ? `Downloading ${formatSongCount(queued)}`
            : "These songs are in your Library",
        );
      } else if (queued > 0) {
        notifyDone(`Downloading ${formatSongCount(queued)}, ${failed} failed`);
      } else {
        notifyError("Couldn't download these songs");
      }
    },
  });

  // Gone from Aurral's downloads but not yet the Library's: landed and
  // waiting for the scan, or failed. Only a read of the downloads made since
  // Aurral took the request can say it's gone.
  const landingKey = items
    .filter(({ id, track }) => {
      const ask = asked[id];
      return (
        ask?.state === "requested" &&
        !track.owned &&
        !listed.has(id) &&
        (!ask.queued || listReadAt >= ask.at)
      );
    })
    .map(({ id }) => id)
    .join("\n");
  const landingSince = useRef(new Map<string, number>());
  useEffect(() => {
    const since = landingSince.current;
    const landing = new Set(landingKey ? landingKey.split("\n") : []);
    for (const id of since.keys()) {
      if (!landing.has(id)) since.delete(id);
    }
    const now = Date.now();
    for (const id of landing) {
      if (!since.has(id)) since.set(id, now);
    }
    if (since.size === 0) return;
    const firstDue = Math.min(...since.values()) + LANDING_MS;
    const timer = setTimeout(() => {
      const due = [...since]
        .filter(([, at]) => at + LANDING_MS <= Date.now())
        .map(([id]) => id);
      // Read once more first: the scan's report never reaches a phone whose
      // live connection is down.
      void queryClient
        .refetchQueries({
          queryKey: discoverKeys.editorialPlaylistAll(),
          type: "active",
        })
        .then(() => setAsked((current) => due.reduce(without, current)));
    }, firstDue - now);
    return () => clearTimeout(timer);
  }, [landingKey, queryClient]);

  const states = useMemo(() => {
    const byId: Record<string, TrackDownloadState> = {};
    for (const { id } of items) {
      if (asked[id]?.state === "sending") byId[id] = "sending";
      else if (asked[id] || listed.has(id)) byId[id] = "queued";
    }
    return byId;
  }, [items, asked, listed]);

  // A song asked for already, or on its way, isn't asked for again.
  const missing = items.filter(({ id, track }) => !track.owned && !states[id]);

  const requestOne = singleDownload.mutate;
  const downloadOne = useCallback(
    (item: EditorialTrackItem) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      requestOne(item);
    },
    [requestOne],
  );
  const downloadMissing = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    bulkDownload.mutate(missing);
  };

  return {
    states,
    downloadOne,
    downloadMissing,
    missingCount: missing.length,
    isDownloadingMissing: bulkDownload.isPending,
  };
}
