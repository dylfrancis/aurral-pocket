import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDiscoveryFeedback } from "@/lib/api/discovery-feedback";
import { hiddenArtistKeys } from "@/lib/discover/explore";
import { discoverKeys } from "@/lib/query-keys";

/**
 * Match keys of the artists Discover leaves out: blocked, or turned down with
 * Don't Recommend. Empty while the feedback loads or if it fails.
 */
export function useHiddenArtists() {
  const { data: feedback } = useQuery({
    queryKey: discoverKeys.feedback(),
    queryFn: getDiscoveryFeedback,
    throwOnError: false,
  });
  return useMemo(() => hiddenArtistKeys(feedback), [feedback]);
}
