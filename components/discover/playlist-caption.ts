import { useCallback, useMemo } from "react";
import type { IconKey } from "@/constants/icons";
import { useMadeForYouResponse } from "@/hooks/discover/use-editorial-playlists";
import { formatTrackCount } from "@/lib/discover/format";
import { mixCaption } from "@/lib/discover/explore";
import type { EditorialPlaylistSummary } from "@/lib/types/search";

export type PlaylistCaption = { icon?: IconKey; text: string };

export const trackCountCaption = (
  playlist: EditorialPlaylistSummary,
): PlaylistCaption => ({ text: formatTrackCount(playlist.trackCount) });

/** A mix in From Your Library says what it holds, as on the web. */
export const mixCardCaption = (
  playlist: EditorialPlaylistSummary,
): PlaylistCaption => ({
  text: mixCaption(playlist) ?? formatTrackCount(playlist.trackCount),
});

/**
 * Where a Discover playlist comes from: made for the listener, a community
 * curator, or Aurral's catalog. The listener's own discovery playlists share
 * the catalog's provider, so they're told apart by Made for You's list.
 */
export function useSourceCaption() {
  const { data: madeForYou } = useMadeForYouResponse();
  const personal = useMemo(
    () => new Set((madeForYou?.discovery ?? []).map((playlist) => playlist.id)),
    [madeForYou?.discovery],
  );
  return useCallback(
    (playlist: EditorialPlaylistSummary): PlaylistCaption => {
      if (playlist.provider === "community") {
        return { icon: "community", text: playlist.curator ?? "Community" };
      }
      if (playlist.provider === "mix" || personal.has(playlist.id)) {
        return { icon: "forYou", text: "Made for You" };
      }
      if (playlist.provider === "deezer") {
        return { icon: "public", text: "Deezer" };
      }
      return { icon: "playlist", text: playlist.curator ?? "Aurral" };
    },
    [personal],
  );
}
