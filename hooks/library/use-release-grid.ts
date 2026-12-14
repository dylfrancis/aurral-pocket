import { useCallback, useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useLibraryAlbums } from "@/hooks/library/use-library-albums";
import { libraryAlbumsRef } from "@/lib/library-read";
import { useAlbumsWithTypes } from "@/hooks/library/use-albums-with-types";
import {
  ALBUM_SORT_OPTIONS,
  RELEASE_SORT_OPTIONS,
  type AlbumSortMode,
} from "@/components/library/AlbumSortPicker";
import {
  librarySection,
  matchesReleaseSection,
  type ReleaseSection,
  type SingleOrEpType,
} from "@/lib/release-groups";
import { stripArticle } from "@/lib/strings";
import type { Album, ReleaseGroup } from "@/lib/types/library";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";

type ReleaseGridConfig<T> = {
  getDate: (item: T) => string | null;
  getName: (item: T) => string;
} & (
  | { variant: "albums"; isMissing: (item: T) => boolean }
  | { variant: "releases"; comparePopularity: (a: T, b: T) => number }
);

function sortItems<T>(
  items: T[],
  mode: AlbumSortMode,
  config: ReleaseGridConfig<T>,
): T[] {
  const list = items.slice();
  switch (mode) {
    case "date-desc":
      return list.sort((a, b) => {
        if (!config.getDate(a)) return 1;
        if (!config.getDate(b)) return -1;
        return (
          new Date(config.getDate(b)!).getTime() -
          new Date(config.getDate(a)!).getTime()
        );
      });
    case "date-asc":
      return list.sort((a, b) => {
        if (!config.getDate(a)) return 1;
        if (!config.getDate(b)) return -1;
        return (
          new Date(config.getDate(a)!).getTime() -
          new Date(config.getDate(b)!).getTime()
        );
      });
    case "name-asc":
      return list.sort((a, b) =>
        stripArticle(config.getName(a)).localeCompare(
          stripArticle(config.getName(b)),
        ),
      );
    case "name-desc":
      return list.sort((a, b) =>
        stripArticle(config.getName(b)).localeCompare(
          stripArticle(config.getName(a)),
        ),
      );
    case "missing":
      if (config.variant !== "albums") return list;
      return list.sort((a, b) => {
        const aMissing = config.isMissing(a);
        const bMissing = config.isMissing(b);
        if (aMissing !== bMissing) return aMissing ? -1 : 1;
        if (!config.getDate(a)) return 1;
        if (!config.getDate(b)) return -1;
        return (
          new Date(config.getDate(b)!).getTime() -
          new Date(config.getDate(a)!).getTime()
        );
      });
    case "popularity-desc":
      if (config.variant !== "releases") return list;
      return list.sort(config.comparePopularity);
    case "popularity-asc":
      if (config.variant !== "releases") return list;
      return list.sort((a, b) => config.comparePopularity(b, a));
  }
}

function primaryType<T>(item: T, variant: ReleaseGridConfig<T>["variant"]) {
  return variant === "albums"
    ? (item as Album).albumType
    : (item as ReleaseGroup)["primary-type"];
}

export function useReleaseGrid<T>(config: ReleaseGridConfig<T>) {
  const { artistId, artistMbid, section, artistName } = useLocalSearchParams<{
    artistId: string;
    artistMbid: string;
    section: ReleaseSection;
    title: string;
    artistName: string;
  }>();

  const {
    data: rawAlbums,
    isLoading: albumsLoading,
    refetch,
  } = useLibraryAlbums(libraryAlbumsRef({ artistId, artistMbid }));
  const {
    albums: typedAlbums,
    otherReleases,
    isLoadingTypes,
  } = useAlbumsWithTypes(artistMbid, rawAlbums);

  const { refreshing, onRefresh: handleRefresh } = usePullToRefresh(refetch);

  const [sortMode, setRawSortMode] = useState<AlbumSortMode>("date-desc");
  const setSortMode = useCallback((mode: AlbumSortMode) => {
    setRawSortMode(mode);
  }, []);

  const [searchQuery, setSearchQuery] = useState("");
  const [releaseType, setReleaseType] = useState<SingleOrEpType>("both");

  const sourceItems = useMemo(() => {
    if (config.variant === "albums") {
      return (typedAlbums?.filter((a) => librarySection(a) === section) ??
        []) as T[];
    }
    return (otherReleases?.filter((rg) => matchesReleaseSection(rg, section)) ??
      []) as T[];
  }, [config.variant, typedAlbums, otherReleases, section]);

  const holdsBothKinds =
    new Set(sourceItems.map((item) => primaryType(item, config.variant))).size >
    1;
  const offersReleaseType = section === "singles-eps" && holdsBothKinds;
  const typeItems = useMemo(
    () =>
      offersReleaseType && releaseType !== "both"
        ? sourceItems.filter(
            (item) => primaryType(item, config.variant) === releaseType,
          )
        : sourceItems,
    [offersReleaseType, releaseType, sourceItems, config.variant],
  );

  const filteredItems = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return typeItems;
    return typeItems.filter((item) =>
      config.getName(item).toLowerCase().includes(trimmed),
    );
  }, [typeItems, searchQuery, config]);

  const items = useMemo(
    () => sortItems(filteredItems, sortMode, config),
    [filteredItems, sortMode, config],
  );

  const hasUnderlyingItems = sourceItems.length > 0;

  const isLoading =
    config.variant === "albums"
      ? albumsLoading
      : albumsLoading || isLoadingTypes;

  return {
    items,
    isLoading,
    refreshing,
    handleRefresh,
    sortMode,
    setSortMode,
    sortOptions:
      config.variant === "releases" ? RELEASE_SORT_OPTIONS : ALBUM_SORT_OPTIONS,
    searchQuery,
    setSearchQuery,
    /** Undefined where the list holds one kind, so there's nothing to pick. */
    releaseType: offersReleaseType ? releaseType : undefined,
    setReleaseType,
    hasUnderlyingItems,
    artistId,
    artistMbid,
    artistName: artistName ?? "",
    rawAlbums,
  };
}
