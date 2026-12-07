import {
  useMutation,
  useMutationState,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { applyReviewDecisions } from "@/lib/activity-review";
import { approveBlockedJob, denyBlockedJob } from "@/lib/api/flow";
import { activityKeys, flowKeys } from "@/lib/query-keys";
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
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
      // Approving imports the track into its playlist, so flow status is stale.
      queryClient.invalidateQueries({ queryKey: flowKeys.status() });
    },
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
