import { useCallback } from "react";
import { useRouter, type ErrorBoundaryProps } from "expo-router";
import type { ReleaseRoute } from "@/components/shazam/ShazamMatchResult";
import { ShazamHistoryScreen } from "@/components/shazam/ShazamHistoryScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";
import { useOpenArtist } from "@/hooks/use-open-artist";

/** Opened from the Shazam sheet, so its pages open in the same tab. */
export default function ShazamHistoryRoute() {
  const router = useRouter();
  const openArtist = useOpenArtist();

  const viewArtist = useCallback(
    (mbid: string, name: string) => openArtist({ mbid, name }),
    [openArtist],
  );
  const viewRelease = useCallback(
    (params: ReleaseRoute) =>
      router.push({ pathname: "/release/[mbid]", params }),
    [router],
  );
  const searchManually = useCallback(
    (q: string) =>
      router.push({ pathname: "/results", params: { q, filter: "artists" } }),
    [router],
  );

  return (
    <ShazamHistoryScreen
      onViewArtist={viewArtist}
      onViewRelease={viewRelease}
      onSearchManually={searchManually}
    />
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <RouteErrorBoundary {...props} message="Failed to load Shazam History" />
  );
}
