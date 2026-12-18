import { useCallback, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import type { TrackDownloadState } from "@/components/discover/BrowseTrackRow";
import type { EditorialTrackItem } from "@/components/discover/EditorialTrackRow";
import {
  afterTrackRequests,
  noteTrackRequests,
  useActiveDownloads,
  useCanAddSongs,
  type TrackRequestOutcome,
} from "@/hooks/library/use-add-track-to-library";
import { requestTrackDownload } from "@/lib/api/library";
import { notifyDone, notifyError } from "@/lib/feedback";
import {
  editorialTrackRequest,
  isSongDownloading,
  songRequestKey,
  type ActiveDownloadIndex,
} from "@/lib/library-downloads";
import { mapWithLimit } from "@/lib/map-with-limit";
import type { EditorialTrack } from "@/lib/types/search";

const DOWNLOAD_CONCURRENCY = 3;

const NONE: readonly string[] = [];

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
 * time from a row's ↓ or all at once. A song on its way, downloading or
 * waiting to land, shows a clock however it was asked for, and isn't asked
 * for again.
 */
export function usePlaylistDownloads(items: readonly EditorialTrackItem[]) {
  // Songs on their way to Aurral. Once it takes one, its downloads say where
  // the song is.
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const markSending = (id: string, isSending: boolean) =>
    setSending((current) => {
      const next = new Set(current);
      if (isSending) next.add(id);
      else next.delete(id);
      return next;
    });

  const queryClient = useQueryClient();
  const canAdd = useCanAddSongs();
  const selectOnTheirWay = useCallback(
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
  const { data: onTheirWayIds = NONE } = useActiveDownloads(
    selectOnTheirWay,
    canAdd && items.length > 0,
  );
  const onTheirWay = useMemo(() => new Set(onTheirWayIds), [onTheirWayIds]);

  const singleDownload = useMutation({
    mutationFn: (item: EditorialTrackItem) => requestDownload(item.track),
    onMutate: (item) => markSending(item.id, true),
    onSuccess: (outcome, item) => {
      const { result } = outcome;
      void afterTrackRequests(queryClient, [outcome]);
      markSending(item.id, false);
      // Android shows only a toast's title, so the song goes there.
      notifyDone(
        result.alreadyOwned
          ? `${item.track.trackName} is in your Library`
          : `Downloading ${item.track.trackName}`,
      );
    },
    onError: (requestError, item) => {
      markSending(item.id, false);
      notifyError("Couldn't download this song", requestError);
    },
  });

  const bulkDownload = useMutation({
    mutationFn: async (missing: EditorialTrackItem[]) => {
      const results = await mapWithLimit(
        missing,
        DOWNLOAD_CONCURRENCY,
        async (item) => {
          markSending(item.id, true);
          try {
            const outcome = await requestDownload(item.track);
            // On its way now, not once the whole list has been asked for.
            noteTrackRequests(queryClient, [outcome]);
            return outcome;
          } catch {
            return null;
          } finally {
            markSending(item.id, false);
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

  const states = useMemo(() => {
    const byId: Record<string, TrackDownloadState> = {};
    for (const { id } of items) {
      if (sending.has(id)) byId[id] = "sending";
      else if (onTheirWay.has(id)) byId[id] = "queued";
    }
    return byId;
  }, [items, sending, onTheirWay]);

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
