import { useMemo } from "react";
import {
  useFavoritesStatus,
  useSavedItems,
  type FavoritesStatus,
  type SaveStatus,
} from "@/lib/offline/saved-library";

/**
 * A save still to finish. What Favorites keeps is one, not one for each song:
 * it can hold a thousand.
 */
export type UnfinishedSave = SaveStatus | FavoritesStatus;

/** This account's saves that are running, waiting or short of songs. */
export function useUnfinishedSaves(): UnfinishedSave[] {
  const saves = useSavedItems();
  const favorites = useFavoritesStatus();
  return useMemo(() => {
    const own = saves.filter(
      ({ state, item }) => state !== "saved" && !(favorites && item.favorite),
    );
    return favorites && favorites.state !== "saved" ? [favorites, ...own] : own;
  }, [saves, favorites]);
}

export function unfinishedSaveKey(save: UnfinishedSave): string {
  return "item" in save
    ? `save:${save.item.kind}:${save.item.id}`
    : "save:favorites";
}

export function unfinishedSaveNames(save: UnfinishedSave): {
  title: string;
  subtitle: string;
} {
  if (!("item" in save)) {
    return {
      title: "Favorites",
      subtitle: save.mode === "songs" ? "Songs" : "Songs and albums",
    };
  }
  const { item } = save;
  switch (item.kind) {
    case "album":
      return { title: item.route.title, subtitle: item.route.artistName };
    case "playlist":
      return { title: item.playlist.name, subtitle: "Playlist" };
    case "song":
      return { title: item.track.title, subtitle: item.track.artist };
  }
}
