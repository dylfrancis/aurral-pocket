import { useCallback, useMemo, useState } from "react";
import { songKey } from "@/lib/playlist-recommendations";
import type { FlowJob } from "@/lib/types/flow";

/**
 * Songs added from the page, listed at the playlist's end before the server
 * has run the queued add, as it appends them there. Each goes once the
 * playlist lists it, or when its add fails.
 */
export function usePendingPlaylistAdds(jobs: FlowJob[]) {
  const [pending, setPending] = useState<FlowJob[]>([]);

  const drop = useCallback((id: string) => {
    setPending((current) => current.filter((job) => job.id !== id));
  }, []);

  const add = useCallback((job: FlowJob) => {
    setPending((current) =>
      current.some((entry) => entry.id === job.id)
        ? current
        : [...current, job],
    );
  }, []);

  // By name, or by recording when the server lists it under another title.
  const waiting = useMemo(() => {
    const listed = new Set(jobs.map(songKey));
    const listedRecordings = new Set(jobs.map((job) => job.trackMbid));
    return pending.filter(
      (job) =>
        !listed.has(songKey(job)) &&
        !(job.trackMbid && listedRecordings.has(job.trackMbid)),
    );
  }, [jobs, pending]);
  const waitingIds = useMemo(
    () => new Set(waiting.map((job) => job.id)),
    [waiting],
  );
  const merged = useMemo(
    () => (waiting.length > 0 ? [...jobs, ...waiting] : jobs),
    [jobs, waiting],
  );
  const isWaiting = useCallback(
    (job: FlowJob) => waitingIds.has(job.id),
    [waitingIds],
  );

  return { jobs: merged, isWaiting, add, drop };
}
