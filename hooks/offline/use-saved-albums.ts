import { useMemo } from "react";
import type { SavedFavoriteAlbumSortMode } from "@/components/library/AlbumSortPicker";
import { useSavedItems, type SavedAlbum } from "@/lib/offline/saved-library";
import { stripArticle } from "@/lib/strings";
import type { Album } from "@/lib/types/library";

type SavedCard = { album: Album; savedAt: number; favoriteRank: number };

/**
 * The account's saved albums, as an album grid shows them. The library's grid
 * pages, searches and sorts on the server, which can't say what's saved and
 * can't answer offline, so these are searched and sorted on the phone.
 * `favorites` keeps only the albums that are favorites.
 *
 * Each card is keyed by the save, so the page it opens is the one that was
 * saved. "Recently Added" means recently saved here.
 */
export function useSavedAlbums(
  query: string,
  sortMode: SavedFavoriteAlbumSortMode,
  { favorites = false } = {},
) {
  const saves = useSavedItems();
  return useMemo(() => {
    const byId = new Map<string, SavedAlbum>();
    const cards: SavedCard[] = [];
    for (const { item } of saves) {
      if (item.kind !== "album") continue;
      if (favorites && !item.favorite) continue;
      byId.set(item.id, item);
      cards.push({
        album: savedAlbumCard(item),
        savedAt: item.savedAt,
        favoriteRank: item.favoriteRank ?? Number.MAX_SAFE_INTEGER,
      });
    }

    const needle = query.trim().toLowerCase();
    const matching = needle
      ? cards.filter(({ album }) =>
          `${album.albumName}\n${album.artistName}`
            .toLowerCase()
            .includes(needle),
        )
      : cards;

    return {
      albums: sorted(matching, sortMode).map(({ album }) => album),
      savedAlbumFor: (album: Album) => byId.get(album.id),
      hasSaves: cards.length > 0,
    };
  }, [saves, query, sortMode, favorites]);
}

/** A saved album as a card or row draws it, keyed by its save. */
export function savedAlbumCard(item: SavedAlbum): Album {
  const { route } = item;
  const album: Album = item.album ?? {
    id: item.id,
    artistId: route.artistId,
    artistName: route.artistName,
    mbid: route.albumMbid,
    albumName: route.title,
    title: route.title,
    releaseDate: null,
    monitored: false,
    statistics: {
      trackCount: item.tracks.length,
      sizeOnDisk: 0,
      percentOfTracks: 100,
    },
    ...(route.coverUrl ? { coverUrl: route.coverUrl } : {}),
  };
  return { ...album, id: item.id };
}

export function byAlbumName(a: Album, b: Album): number {
  return stripArticle(a.albumName).localeCompare(stripArticle(b.albumName));
}

export function byAlbumArtist(a: Album, b: Album): number {
  return (
    stripArticle(a.artistName).localeCompare(stripArticle(b.artistName)) ||
    byAlbumName(a, b)
  );
}

function sorted(
  cards: SavedCard[],
  mode: SavedFavoriteAlbumSortMode,
): SavedCard[] {
  const list = [...cards];
  switch (mode) {
    case "favorited":
      return list.sort((a, b) => a.favoriteRank - b.favoriteRank);
    case "name-asc":
      return list.sort((a, b) => byAlbumName(a.album, b.album));
    case "name-desc":
      return list.sort((a, b) => byAlbumName(b.album, a.album));
    case "artist-asc":
      return list.sort((a, b) => byAlbumArtist(a.album, b.album));
    case "artist-desc":
      return list.sort((a, b) => byAlbumArtist(b.album, a.album));
    case "newest":
      return list.sort((a, b) => b.savedAt - a.savedAt);
  }
}
