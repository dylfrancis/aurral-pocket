import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPlaylistRecommendations } from "@/lib/api/flow";
import {
  SHOWN_RECOMMENDATIONS,
  recommendationId,
  shownRecommendations,
  songKey,
  type RecommendationRow,
} from "@/lib/playlist-recommendations";
import { flowKeys } from "@/lib/query-keys";
import type { FlowJob } from "@/lib/types/flow";

/**
 * The ten suggestions a playlist shows, leaving out its own songs. Refresh
 * moves on through the server's set of 30, and asks for a new set only after
 * the last ten. Nothing is read until `enabled`.
 */
export function usePlaylistRecommendations(
  playlistId: string,
  jobs: FlowJob[],
  enabled: boolean,
) {
  const [batch, setBatch] = useState(0);
  const [offset, setOffset] = useState(0);

  const query = useQuery({
    queryKey: flowKeys.recommendations(playlistId, batch),
    queryFn: () =>
      getPlaylistRecommendations(playlistId, { refresh: batch > 0 }),
    enabled,
    // A set stays until Refresh replaces it. Fetching a refreshed set again
    // would get a new one and change the rows while they're being read.
    staleTime: Infinity,
    // A set goes once nothing shows it. The server keeps its own, which a
    // Refresh replaces, so the page opened again asks for that.
    gcTime: 0,
  });

  // A song added here is among `jobs` from the tap, before the server lists it.
  const inPlaylist = useMemo(() => new Set(jobs.map(songKey)), [jobs]);

  const tracks = query.data?.tracks;
  const available = useMemo(() => {
    const listed = new Set(inPlaylist);
    return (tracks ?? []).flatMap((track): RecommendationRow[] => {
      // Once each, so each row's id is its own.
      const key = songKey(track);
      if (listed.has(key)) return [];
      listed.add(key);
      return [{ id: recommendationId(playlistId, track), track }];
    });
  }, [tracks, inPlaylist, playlistId]);
  const shown = useMemo(
    () => shownRecommendations(available, offset),
    [available, offset],
  );

  // Values, not updates, so a second tap before the next render does nothing
  // more than the first.
  const { isFetching } = query;
  const refresh = useCallback(() => {
    if (isFetching) return;
    if (offset + SHOWN_RECOMMENDATIONS < available.length) {
      setOffset(offset + SHOWN_RECOMMENDATIONS);
      return;
    }
    setOffset(0);
    setBatch(batch + 1);
  }, [isFetching, offset, available.length, batch]);

  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);

  return {
    source: query.data?.source,
    shown,
    /** Every song in the set has been added, and Refresh can bring more. */
    usedUp: !!tracks?.length && available.length === 0,
    isPending: query.isPending,
    isError: query.isError,
    isFetching,
    refresh,
    retry,
  };
}
