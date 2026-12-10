import {
  PLAYLIST_SORT_OPTIONS,
  type PlaylistSortMode,
} from "@/components/library/AlbumSortPicker";
import { useRememberedListValue } from "@/hooks/library/use-library-view";
import { playlistPlayedAt, type PlaylistPlays } from "@/lib/playlist-plays";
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

type Sortable = Pick<SharedPlaylist, "id" | "name" | "createdAt" | "updatedAt">;

/**
 * The playlists in `sort` order. A descending sort reverses the ascending
 * one, ties included: the server lists playlists in the order they were
 * made, so Newest First stays right for any that share a timestamp.
 *
 * Recently Played lists the ones played on this phone, last played first,
 * then the rest newest first.
 */
export function sortPlaylists<T extends Sortable>(
  playlists: readonly T[],
  sort: PlaylistSortMode,
  plays: PlaylistPlays,
): T[] {
  if (sort === "played") {
    const newest = sortPlaylists(playlists, "date-desc", plays);
    const playedAt = (playlist: T) => playlistPlayedAt(plays, playlist.id);
    const played = newest
      .filter((playlist) => playedAt(playlist) !== undefined)
      .sort((a, b) => (playedAt(b) ?? 0) - (playedAt(a) ?? 0));
    return [
      ...played,
      ...newest.filter((playlist) => playedAt(playlist) === undefined),
    ];
  }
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
