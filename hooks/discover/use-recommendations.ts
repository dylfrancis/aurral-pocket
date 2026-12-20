import { useMemo } from "react";
import { useDiscovery } from "@/hooks/discover";
import { matchesArtistKeys } from "@/lib/discover/explore";
import { recommendationContext } from "@/lib/discover/recommended";
import type { BasedOnArtist, DiscoveryArtist } from "@/lib/types/search";
import { useHiddenArtists } from "./use-hidden-artists";

const NO_ARTISTS: DiscoveryArtist[] = [];
const NO_SEEDS: BasedOnArtist[] = [];
const NO_GENRES: string[] = [];

export function useRecommendations() {
  const { data, dataUpdatedAt, isLoading, isError, refetch } = useDiscovery();
  const hidden = useHiddenArtists();
  // As For You's rows leave them out.
  const recommendations = useMemo(
    () =>
      (data?.recommendations ?? NO_ARTISTS).filter(
        (artist) => !matchesArtistKeys(artist, hidden),
      ),
    [data?.recommendations, hidden],
  );
  const basedOn = data?.basedOn ?? NO_SEEDS;
  const topGenres = data?.topGenres ?? NO_GENRES;

  // Discover stays mounted for the app's life, so "new" is measured from the
  // latest fetch, not from when the screen mounted.
  const context = useMemo(
    () => recommendationContext(recommendations, basedOn, dataUpdatedAt),
    [recommendations, basedOn, dataUpdatedAt],
  );

  return { isLoading, isError, refetch, recommendations, topGenres, context };
}
