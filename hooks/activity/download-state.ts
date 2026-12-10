import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { activityKeys, flowKeys, libraryKeys } from "@/lib/query-keys";

/**
 * Reread what shows downloads after one is requested, stopped or decided on.
 * Activity lists every kind. `library` adds the Library's download marks and
 * running downloads; `flow` adds the flow playlists' status and jobs.
 * `jobs: false` leaves the jobs alone, for a change the server shows only
 * later: a reread now would undo the rows just set.
 */
export function invalidateDownloadState(
  queryClient: QueryClient,
  {
    library = false,
    flow = false,
    jobs = true,
  }: { library?: boolean; flow?: boolean; jobs?: boolean },
) {
  const keys: QueryKey[] = [activityKeys.feedAll()];
  if (library) {
    keys.push(libraryKeys.downloadStatusesAll(), libraryKeys.activeDownloads());
  }
  if (flow) {
    keys.push(flowKeys.status());
    if (jobs) keys.push(flowKeys.jobsAll());
  }
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
