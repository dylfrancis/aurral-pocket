import {
  useMutation,
  useMutationState,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { invalidateDownloadState } from "@/hooks/activity/download-state";
import { applyReviewDecisions } from "@/lib/activity-review";
import { approveBlockedJob, denyBlockedJob } from "@/lib/api/flow";
import { activityKeys } from "@/lib/query-keys";
import type { ActivityPage } from "@/lib/types/activity";

const DECISION_KEY = ["activity", "reviewDecision"];

function useJobDecision(
  statusLabel: string,
  mutationFn: (jobId: string) => Promise<unknown>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: DECISION_KEY,
    meta: { statusLabel },
    mutationFn,
    onSuccess: (_result, jobId) => {
      queryClient.setQueriesData<InfiniteData<ActivityPage>>(
        { queryKey: activityKeys.pagesAll() },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: applyReviewDecisions(page.items, [{ jobId, statusLabel }]),
            })),
          },
      );
    },
    // Approving imports the track into its playlist.
    onSettled: () => invalidateDownloadState(queryClient, { flow: true }),
  });
}

/**
 * Decisions Aurral hasn't answered yet. Kept out of the cached pages, because
 * a refetch meanwhile would bring the track back.
 */
export function usePendingReviewDecisions() {
  return useMutationState({
    filters: { mutationKey: DECISION_KEY, status: "pending" },
    select: ({ state, meta }) => ({
      jobId: state.variables as string,
      statusLabel: meta?.statusLabel as string,
    }),
  });
}

export function useApproveBlockedJob() {
  return useJobDecision("Approving", approveBlockedJob);
}

export function useDenyBlockedJob() {
  return useJobDecision("Denying", denyBlockedJob);
}
