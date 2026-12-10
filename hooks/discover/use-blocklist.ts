import {
  queryOptions,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
  type QueryClient,
} from "@tanstack/react-query";
import {
  addDiscoveryFeedback,
  deleteDiscoveryFeedback,
  getDiscoveryFeedback,
} from "@/lib/api/discovery-feedback";
import { selectBlockedArtists } from "@/lib/blocklist";
import { notifyError } from "@/lib/feedback";
import { discoverKeys } from "@/lib/query-keys";
import type { BlockedArtist } from "@/lib/types/discovery-feedback";

export function blocklistQueryOptions() {
  return queryOptions({
    queryKey: discoverKeys.feedback(),
    queryFn: getDiscoveryFeedback,
    // The list is derived, so the selector runs on the raw feedback rows and
    // the same cache entry stays reusable by any other feedback consumer.
    select: selectBlockedArtists,
    throwOnError: (_error, query) => query.state.data === undefined,
  });
}

/**
 * Reread the feedback rows, and the recommendations: the server filters them
 * by feedback, so they are stale the moment it changes.
 */
export function invalidateFeedback(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: discoverKeys.feedback() });
  void queryClient.invalidateQueries({ queryKey: discoverKeys.discovery() });
}

/**
 * Caller must be inside a Suspense + ErrorBoundary.
 */
export function useBlocklistSuspense() {
  return useSuspenseQuery(blocklistQueryOptions());
}

export function useBlocklistMutations() {
  const queryClient = useQueryClient();

  const invalidate = () => invalidateFeedback(queryClient);

  const blockArtist = useMutation({
    mutationFn: (artist: {
      id?: string | null;
      name: string;
      /** Where the block came from, recorded on the feedback row. */
      sourceContext?: string;
    }) =>
      addDiscoveryFeedback({
        action: "block_artist",
        artistId: artist.id ?? null,
        artistName: artist.name,
        sourceContext: artist.sourceContext ?? "blocklist",
      }),
    onSuccess: invalidate,
    onError: () => notifyError("Couldn't block artist"),
  });

  const unblockArtist = useMutation({
    mutationFn: (blocked: BlockedArtist) => deleteDiscoveryFeedback(blocked.id),
    onSuccess: invalidate,
    onError: () => notifyError("Couldn't unblock artist"),
  });

  return { blockArtist, unblockArtist };
}
