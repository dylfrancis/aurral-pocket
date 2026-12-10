import { useCallback } from "react";
import { useRouter, type Href } from "expo-router";
import type { ReleaseRoute } from "@/components/shazam/ShazamMatchResult";
import { ShazamHistoryScreen } from "@/components/shazam/ShazamHistoryScreen";

/**
 * Settings sits over the tabs, so a page a match opens closes it first. The
 * paths name their tab: Library has every page a match opens, Search the
 * results.
 */
export default function ShazamHistorySettings() {
  const router = useRouter();
  const leaveFor = useCallback(
    (href: Href) => router.dismissTo(href),
    [router],
  );

  const viewArtist = useCallback(
    (mbid: string, name: string) =>
      leaveFor({
        pathname: "/(app)/(tabs)/(library)/artist/[mbid]",
        params: { mbid, name },
      }),
    [leaveFor],
  );
  const viewRelease = useCallback(
    (params: ReleaseRoute) =>
      leaveFor({ pathname: "/(app)/(tabs)/(library)/release/[mbid]", params }),
    [leaveFor],
  );
  const searchManually = useCallback(
    (q: string) =>
      leaveFor({
        pathname: "/(app)/(tabs)/(search)/results",
        params: { q, filter: "artists" },
      }),
    [leaveFor],
  );

  return (
    <ShazamHistoryScreen
      onViewArtist={viewArtist}
      onViewRelease={viewRelease}
      onSearchManually={searchManually}
    />
  );
}
