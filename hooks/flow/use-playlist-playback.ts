import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { notifyError } from "@/lib/feedback";
import { isOffline } from "@/lib/offline/network";
import { canPlayNow } from "@/lib/offline/saved-library";
import { cachedAlbumCover, fillQueueCovers } from "@/hooks/player/queue-covers";
import { playQueueFrom } from "@/lib/player/player";
import { activeAccountId } from "@/lib/account-scope";
import { recordPlaylistPlay } from "@/lib/playlist-plays";
import {
  collectionPlayerContext,
  jobToPlayerTrack,
  queueableJobs,
  type PlaybackCollection,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { FlowJob } from "@/lib/types/flow";

/** The queue's context is what keeps it playing when its page closes. */
export function usePlaylistPlayback(
  collection: PlaybackCollection,
  jobs: FlowJob[],
) {
  const queryClient = useQueryClient();

  // The queue is built at the tap, not held in a memo: each URL carries the
  // session token, which can change while the page stays open.
  const start = useCallback(
    async ({
      startId,
      shuffled,
    }: {
      /** The tapped song. Left out, shuffle picks one, or the first plays. */
      startId?: string;
      /** Left out, shuffle stays as it is, for a tapped song. */
      shuffled?: boolean;
    }) => {
      const items = queueableJobs(jobs, collection, startId)
        .map((job) =>
          jobToPlayerTrack(
            job,
            collection,
            cachedAlbumCover(queryClient, job.albumMbid),
          ),
        )
        .filter((item): item is PlayerTrack => item !== null);
      // Starting a track the queue doesn't hold would drop the old queue and
      // then fail. Offline, the queue holds only saved tracks, so the pick
      // comes from those.
      const playable = items.filter((item) => canPlayNow(item.id));
      const first = startId
        ? playable.find((item) => item.id === startId)
        : playable[shuffled ? Math.floor(Math.random() * playable.length) : 0];
      if (!first) {
        if (isOffline()) toastNotSaved();
        else notifyError("Cannot play this track");
        return;
      }
      // The account now, while the one that started it is still open.
      const account = activeAccountId();
      try {
        const started = await playQueueFrom(
          items,
          first.id,
          collectionPlayerContext(collection),
          { shuffle: shuffled },
        );
        if (!started) {
          toastNotSaved();
          return;
        }
        // A static playlist's play is recorded with its queue. A flow's
        // queue has no playlist, so it's recorded here, for Recently Played
        // when the flow is listed in Playlists.
        if (collection.kind === "flow") {
          void recordPlaylistPlay(collection.id, account);
        }
        // The track that's starting goes first: its cover is the one on screen.
        void fillQueueCovers(queryClient, [first, ...items]);
      } catch (error) {
        notifyError("Playback failed", error);
      }
    },
    [jobs, collection, queryClient],
  );

  const playFrom = useCallback(
    (jobId: string) => start({ startId: jobId }),
    [start],
  );
  const playAll = useCallback(() => start({ shuffled: false }), [start]);
  const shuffle = useCallback(() => start({ shuffled: true }), [start]);

  return {
    canPlay: queueableJobs(jobs, collection).length > 0,
    playFrom,
    playAll,
    shuffle,
  };
}
