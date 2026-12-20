import { useMemo } from "react";
import { useRouter } from "expo-router";

/** A list of playlists For You or Explore shows only part of. */
export type ExploreCollection = "community" | "made-for-you" | "for-you";

export type ExplorePlaylistsTarget = {
  /** The Explore page the row is on; Explore's home without one. */
  category?: string;
  section?: string;
  collection?: ExploreCollection;
  name: string;
};

/** Explore's pages, pushed onto the current tab. Search All Music opens Search. */
export function useOpenExplore() {
  const router = useRouter();
  return useMemo(
    () => ({
      category: (category: string, name: string) => {
        if (category === "genres") {
          router.push("/explore/genres");
          return;
        }
        router.push({
          pathname: "/explore/[category]",
          params: { category, name },
        });
      },
      playlists: ({
        category,
        section,
        collection,
        name,
      }: ExplorePlaylistsTarget) =>
        router.push({
          pathname: "/explore-playlists",
          params: {
            name,
            ...(category ? { category } : {}),
            ...(section ? { section } : {}),
            ...(collection ? { collection } : {}),
          },
        }),
      keepExploring: () => router.push("/keep-exploring"),
      searchAllMusic: (query: string) =>
        router.push({ pathname: "/results", params: { q: query } }),
    }),
    [router],
  );
}
