import {
  PLAYLIST_SORT_OPTIONS,
  type PlaylistSortMode,
} from "@/components/library/AlbumSortPicker";
import { useRememberedListValue } from "@/hooks/library/use-library-view";
import type { SharedPlaylist } from "@/lib/types/flow";

export const DEFAULT_PLAYLIST_SORT: PlaylistSortMode = "date-desc";

function readSort(stored: unknown): PlaylistSortMode {
  return (
    PLAYLIST_SORT_OPTIONS.find((option) => option.key === stored)?.key ??
    DEFAULT_PLAYLIST_SORT
  );
}

/**
 * The Playlists list's sort, remembered across launches. Add to Playlist
 * lists the playlists in the same order.
 */
export function usePlaylistSort() {
  return useRememberedListValue("library-playlists", readSort);
}

function compareNames(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/**
 * The playlists in `sort` order. A descending sort reverses the ascending
 * one, ties included: the server lists playlists in the order they were
 * made, so Newest First stays right for any that share a timestamp.
 */
export function sortPlaylists<
  T extends Pick<SharedPlaylist, "name" | "createdAt" | "updatedAt">,
>(playlists: readonly T[], sort: PlaylistSortMode): T[] {
  const ascending = [...playlists].sort((a, b) => {
    if (sort === "name-asc" || sort === "name-desc") {
      return compareNames(a.name, b.name);
    }
    if (sort === "edited") return a.updatedAt - b.updatedAt;
    return a.createdAt - b.createdAt;
  });
  return sort === "date-asc" || sort === "name-asc"
    ? ascending
    : ascending.reverse();
}
