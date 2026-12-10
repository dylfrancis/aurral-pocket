import {
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { invalidateDownloadState } from "@/hooks/activity/download-state";
import { cancelQueuedDownloads } from "@/lib/api/activity";
import { updateWorkerSettings } from "@/lib/api/flow";
import { notifyError } from "@/lib/feedback";
import { activityKeys, flowKeys } from "@/lib/query-keys";
import type { ActivityPage } from "@/lib/types/activity";

export function useCancelQueuedDownloads() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (cause: string | null) => cancelQueuedDownloads(cause),
    onError: () => notifyError("Couldn't cancel the downloads"),
    onSettled: () =>
      invalidateDownloadState(queryClient, { library: true, flow: true }),
  });
}

function setCachedPaused(queryClient: QueryClient, paused: boolean) {
  queryClient.setQueriesData<InfiniteData<ActivityPage>>(
    { queryKey: activityKeys.pagesAll() },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({ ...page, paused })),
      },
  );
}

/**
 * Pauses or resumes Aurral's download queue, for admins. The banner follows
 * at once; a failure puts it back.
 */
export function usePauseQueue() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (paused: boolean) => updateWorkerSettings({ paused }),
    onMutate: async (paused) => {
      await queryClient.cancelQueries({ queryKey: activityKeys.pagesAll() });
      setCachedPaused(queryClient, paused);
    },
    onError: (_error, paused) => {
      setCachedPaused(queryClient, !paused);
      notifyError(
        paused ? "Couldn't pause the queue" : "Couldn't resume the queue",
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
      void queryClient.invalidateQueries({
        queryKey: flowKeys.workerSettings(),
      });
    },
  });
}
