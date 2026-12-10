import { queryOptions } from "@tanstack/react-query";
import { getServerUrl } from "@/lib/api/client";
import { getServerHealth } from "@/lib/api/health";
import { queryClient } from "@/lib/query-client";
import { authKeys } from "@/lib/query-keys";
import type { ServerFeature } from "@/lib/types/auth";

/**
 * A server's bootstrap, kept for a minute. Keyed by the URL the caller knows
 * the server by: the account's, or the client's, which is the Tailscale
 * gateway's while one is open.
 */
export function serverHealthQueryOptions(serverUrl: string) {
  return queryOptions({
    queryKey: authKeys.health(serverUrl),
    queryFn: getServerHealth,
    staleTime: 60_000,
  });
}

/**
 * The configured server's bootstrap, from the cache while under a minute old.
 * A play can wait on it, so a failure answers at once instead of retrying.
 */
export function fetchServerHealth() {
  return queryClient.fetchQuery({
    ...serverHealthQueryOptions(getServerUrl()),
    retry: false,
  });
}

/**
 * Whether the configured server listed `feature` in the bootstrap last
 * fetched. False until one has been.
 */
export function serverListsFeature(feature: ServerFeature): boolean {
  const health = queryClient.getQueryData(
    serverHealthQueryOptions(getServerUrl()).queryKey,
  );
  return health?.api?.features.includes(feature) ?? false;
}
