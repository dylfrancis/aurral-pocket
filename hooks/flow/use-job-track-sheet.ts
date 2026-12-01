import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTrackActions } from "@/components/library/TrackActionsSheet";
import type {
  TrackMenuAction,
  TrackMenuActionId,
} from "@/components/player/track-menu-types";
import { cachedAlbumCover } from "@/hooks/player/queue-covers";
import { jobLibraryRequest } from "@/lib/library-downloads";
import { useIsOffline } from "@/lib/offline/network";
import {
  collectionPlayerContext,
  isPlayableJob,
  jobToPlayerTrack,
  type PlaybackCollection,
} from "@/lib/player/track-item";
import { jobPageLinks } from "@/lib/song-links";
import { isLibraryAddableJob } from "@/lib/track-job-controls";
import type { FlowJob, SharedPlaylistTrack } from "@/lib/types/flow";

/** A job as a playlist entry, with the reason a flow picked it. */
export function jobPlaylistTrack(job: FlowJob): SharedPlaylistTrack {
  return {
    artistName: job.artistName,
    trackName: job.trackName,
    albumName: job.albumName ?? null,
    artistMbid: job.artistMbid ?? null,
    albumMbid: job.albumMbid ?? null,
    trackMbid: job.trackMbid ?? null,
    reason: job.reason ?? null,
  };
}

/**
 * A flow or playlist track's ⋯ sheet. The page's own actions, such as the
 * track's download controls, go below the common ones. Render a
 * TrackActionsSheet with the result.
 */
export function useJobTrackSheet(
  collection: PlaybackCollection,
  pageActionsFor: (job: FlowJob) => TrackMenuAction[],
  onPageAction: (job: FlowJob, id: TrackMenuActionId) => void,
) {
  const trackActions = useTrackActions();
  const { openItem } = trackActions;
  const queryClient = useQueryClient();
  const playContext = useMemo(
    () => collectionPlayerContext(collection),
    [collection],
  );
  const openJob = useCallback(
    (job: FlowJob) =>
      openItem(
        jobToPlayerTrack(
          job,
          collection,
          // The cover the page already found, so a save has it offline.
          cachedAlbumCover(queryClient, job.albumMbid),
        ),
        playContext,
        {
          title: job.trackName,
          // Only a finished track has a file of its own. A saved-for-later
          // one streams a clip from elsewhere.
          canSaveOffline: job.status === "done",
          libraryRequest: isLibraryAddableJob(job)
            ? { request: jobLibraryRequest(job), requestKey: job.id }
            : undefined,
          links: jobPageLinks(job),
          playlistTrack: job.artistName ? jobPlaylistTrack(job) : undefined,
          extras: {
            actions: pageActionsFor(job),
            onAction: (id) => onPageAction(job, id),
          },
        },
      ),
    [
      openItem,
      collection,
      queryClient,
      playContext,
      pageActionsFor,
      onPageAction,
    ],
  );

  // Only a track waiting for review can have none of these: it has no file,
  // no download controls, and maybe no album or artist to open. The sheet
  // leaves those out offline.
  const offline = useIsOffline();
  const hasTrackMenu = useCallback(
    (job: FlowJob) =>
      isPlayableJob(job) ||
      pageActionsFor(job).length > 0 ||
      (!offline && (!!job.artistMbid || !!job.albumMbid)),
    [pageActionsFor, offline],
  );

  return { ...trackActions, openJob, hasTrackMenu };
}
