import { useCallback, useEffect, useMemo } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useItemActions } from "@/components/actions/item-actions-context";
import { recentReleaseTarget } from "@/components/actions/targets";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { DiscoverReleaseCard } from "@/components/discover/DiscoverReleaseCard";
import { EmptyState } from "@/components/library/EmptyState";
import { Button } from "@/components/ui/Button";
import { MediaRow } from "@/components/ui/MediaRow";
import type { MenuOption } from "@/components/ui/MenuOptions";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import {
  flattenReleaseFeed,
  useReleaseFeed,
} from "@/hooks/discover/use-release-feed";
import { useColors } from "@/hooks/use-colors";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { formatReleaseStatus } from "@/lib/discover/format";
import {
  groupReleasesByMonth,
  recentReleaseRouteParams,
} from "@/lib/discover/releases";
import type { RecentReleaseAlbum, ReleaseWindow } from "@/lib/types/search";

export const NEW_RELEASES_EDGE_PADDING = 16;

/** The web's names for its two lists. */
export const RELEASE_WINDOW_OPTIONS: readonly MenuOption<ReleaseWindow>[] = [
  { key: "released", label: "Out Now" },
  { key: "upcoming", label: "Upcoming" },
];

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    rows.push(items.slice(start, start + size));
  }
  return rows;
}

type Props = {
  when: ReleaseWindow;
  isGrid: boolean;
  numColumns: number;
  /** The page is near its end, so the next page should load. */
  nearEnd: boolean;
};

/**
 * Releases from the listener's artists that the Library lacks, by month. The
 * tabs share one scroll view, so the rows aren't virtualized.
 */
export function NewReleasesTab({ when, isGrid, numColumns, nearEnd }: Props) {
  const colors = useColors();
  const router = useRouter();
  // Repaint the dates when the server format changes.
  useDateTimeFormat();
  const { openAlbum } = useItemActions();
  const {
    data,
    error,
    isPending,
    isRefetching,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useReleaseFeed(when);
  const releases = useMemo(() => flattenReleaseFeed(data), [data]);
  const months = useMemo(() => groupReleasesByMonth(releases), [releases]);

  // A failed page waits for its Try Again or a pull to refresh, not a retry
  // loop.
  useEffect(() => {
    if (
      nearEnd &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    nearEnd,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  ]);

  // A bare path, so expo-router opens it inside the Discover stack.
  const openRelease = useCallback(
    (album: RecentReleaseAlbum) =>
      router.push({
        pathname: "/release/[mbid]",
        params: recentReleaseRouteParams(album),
      }),
    [router],
  );
  const openActions = useCallback(
    (album: RecentReleaseAlbum) => openAlbum(recentReleaseTarget(album)),
    [openAlbum],
  );
  const retryNextPage = useCallback(
    () => void fetchNextPage(),
    [fetchNextPage],
  );

  if (isPending) {
    return (
      <View style={styles.loading}>
        <AlbumCategorySkeleton shape="square" />
        <AlbumCategorySkeleton shape="square" />
      </View>
    );
  }
  // A later page's failure keeps the pages already shown.
  if (error && !data) {
    return (
      <EmptyState
        icon="warning"
        message="Couldn’t load releases"
        actionLabel={isRefetching ? undefined : "Try Again"}
        onAction={() => void refetch()}
      />
    );
  }
  if (releases.length === 0) {
    return (
      <EmptyState
        icon="album"
        message={
          when === "upcoming" ? "No upcoming releases" : "No recent releases"
        }
      />
    );
  }

  return (
    <View>
      {months.map((month) => (
        <View key={month.label}>
          <View style={styles.monthHeader}>
            <SectionHeader title={month.label} />
          </View>
          {isGrid
            ? chunk(month.releases, numColumns).map((row) => (
                <View
                  key={row.map((album) => album.id).join(",")}
                  style={styles.gridRow}
                >
                  {row.map((album) => (
                    <DiscoverReleaseCard
                      key={album.id}
                      album={album}
                      fill
                      onPress={() => openRelease(album)}
                      onLongPress={() => openActions(album)}
                    />
                  ))}
                  {/* Spacers keep a short last row's cards the same width. */}
                  {Array.from({ length: numColumns - row.length }, (_, i) => (
                    <View key={`spacer-${i}`} style={styles.spacer} />
                  ))}
                </View>
              ))
            : month.releases.map((album) => (
                <MediaRow
                  key={album.id}
                  imageType="album"
                  mbid={album.releaseGroupMbid}
                  coverUrl={album.coverUrl ?? undefined}
                  title={album.albumName || album.title || "Untitled"}
                  subtitle={[
                    album.artistName || "Unknown Artist",
                    formatReleaseStatus(album.releaseDate),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  onPress={() => openRelease(album)}
                  onLongPress={() => openActions(album)}
                />
              ))}
        </View>
      ))}
      {isFetchingNextPage ? (
        <ActivityIndicator style={styles.footer} color={colors.subtle} />
      ) : isFetchNextPageError ? (
        <View style={[styles.footer, styles.moreError]}>
          <Text variant="caption">Couldn’t load more releases</Text>
          <Button variant="inline" title="Try Again" onPress={retryNextPage} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    paddingTop: 16,
    gap: 16,
  },
  monthHeader: {
    paddingTop: 16,
  },
  gridRow: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: NEW_RELEASES_EDGE_PADDING,
    paddingBottom: 16,
  },
  spacer: {
    flex: 1,
  },
  footer: {
    paddingVertical: 16,
  },
  moreError: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
