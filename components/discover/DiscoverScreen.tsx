import { DiscoverTabPanel } from "@/components/discover/DiscoverTabPanel";
import { LazyCoversPage, useLazyCoversPage } from "@/components/ui/LazyCovers";
import { DiscoverTabs } from "@/components/discover/DiscoverTabs";
import type { DiscoverTab } from "@/components/discover/discover-tabs";
import { ExploreTab } from "@/components/discover/ExploreTab";
import { ForYouTab } from "@/components/discover/ForYouTab";
import {
  NEW_RELEASES_EDGE_PADDING,
  NewReleasesTab,
  RELEASE_WINDOW_OPTIONS,
} from "@/components/discover/NewReleasesTab";
import { TrendingCharts } from "@/components/discover/TrendingCharts";
import { ShazamSheet } from "@/components/shazam";
import { isShazamAvailable } from "@/modules/shazam";
import { useSheet } from "@/components/ui/AppSheet";
import {
  FILTER_MENU_ICON,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { IS_IOS } from "@/constants/platform";
import { nativeIcon } from "@/constants/icons";
import { useYourRadio } from "@/hooks/discover/use-your-radio";
import { useIsOffline } from "@/lib/offline/network";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { useGridListView } from "@/hooks/use-grid-list-view";
import { discoverKeys, libraryKeys } from "@/lib/query-keys";
import type { ReleaseWindow } from "@/lib/types/search";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { KeyboardController } from "react-native-keyboard-controller";
import { Stack, useRouter } from "expo-router";
import { useScrollHeaderHeight } from "@/hooks/use-scroll-header-height";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  StyleSheet,
} from "react-native";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";

export function DiscoverScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<DiscoverTab>("forYou");
  const [openedTabs, setOpenedTabs] = useState<ReadonlySet<DiscoverTab>>(
    () => new Set(["forYou"]),
  );
  const selectTab = useCallback((next: DiscoverTab) => {
    // Explore's native search field would keep the keyboard, and its typing,
    // under a tab that hides it.
    void KeyboardController.dismiss();
    setOpenedTabs((opened) =>
      opened.has(next) ? opened : new Set(opened).add(next),
    );
    setTab(next);
  }, []);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [releaseWindow, setReleaseWindow] = useState<ReleaseWindow>("released");
  // Renaming this key drops every saved grid or list choice.
  const releasesView = useGridListView(
    "discover-recent-releases",
    "grid",
    NEW_RELEASES_EDGE_PADDING,
  );
  // New Releases loads its next page while the shared scroll view is near its
  // end, which a short page can be before any scroll.
  const [nearEnd, setNearEnd] = useState(false);
  const { page: coversPage, check: checkCovers } = useLazyCoversPage();
  const scrollMetrics = useRef({ offset: 0, height: 0, content: 0 });
  const measureEnd = useCallback(() => {
    const { offset, height, content } = scrollMetrics.current;
    setNearEnd(height > 0 && offset + height * 2 >= content);
  }, []);
  const handleScroll = useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollMetrics.current = {
        offset: nativeEvent.contentOffset.y,
        height: nativeEvent.layoutMeasurement.height,
        content: nativeEvent.contentSize.height,
      };
      measureEnd();
      checkCovers();
    },
    [measureEnd, checkCovers],
  );

  // The header shrinks as the large title collapses; the page's top is where
  // the expanded title ends.
  const headerHeight = useScrollHeaderHeight();
  const expandedHeaderHeight = useRef(0);
  useEffect(() => {
    expandedHeaderHeight.current = Math.max(
      expandedHeaderHeight.current,
      headerHeight,
    );
  }, [headerHeight]);

  const refreshTab = useCallback(async () => {
    const invalidate = (queryKey: readonly unknown[]) =>
      queryClient.invalidateQueries({ queryKey });
    if (tab === "forYou") {
      await Promise.all([
        invalidate(discoverKeys.discovery()),
        invalidate(discoverKeys.explore()),
        invalidate(discoverKeys.madeForYou()),
        invalidate(discoverKeys.community()),
        invalidate(discoverKeys.recentReleases()),
        invalidate(discoverKeys.nearbyShows()),
        invalidate(libraryKeys.albumRail("newest")),
        // Its query only loads on demand, so a failed page is reset, not
        // refetched.
        queryClient.resetQueries({
          queryKey: discoverKeys.exploreArtistsAll(),
        }),
      ]);
    } else if (tab === "explore") {
      await Promise.all([
        invalidate(discoverKeys.exploreAll()),
        invalidate(discoverKeys.community()),
      ]);
    } else if (tab === "newReleases") {
      await invalidate(discoverKeys.releaseFeed(releaseWindow));
    } else {
      await invalidate(discoverKeys.trending());
    }
  }, [queryClient, releaseWindow, tab]);
  const { refreshing, onRefresh } = usePullToRefresh(refreshTab);

  const openArtist = useOpenArtist();
  const shazamSheet = useSheet();

  const isOffline = useIsOffline();
  const { start: startYourRadio, isStarting: yourRadioStarting } =
    useYourRadio();
  const playYourRadio = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    void startYourRadio();
  }, [startYourRadio]);

  // The tabs share one scroll view, so a tab opened from a View All would
  // open partway down.
  const showNewReleases = useCallback(() => {
    selectTab("newReleases");
    scrollRef.current?.scrollTo({
      y: IS_IOS ? -expandedHeaderHeight.current : 0,
      animated: false,
    });
  }, [selectTab]);

  return (
    <>
      <SettingsToolbar />
      <Stack.Toolbar placement="right">
        {tab === "newReleases" ? (
          <Stack.Toolbar.Menu icon={FILTER_MENU_ICON} title="Filters">
            {menuOptionSection(
              "Show",
              RELEASE_WINDOW_OPTIONS,
              releaseWindow,
              setReleaseWindow,
            )}
            {releasesView.viewMenuSection}
          </Stack.Toolbar.Menu>
        ) : null}
        <Stack.Toolbar.Button
          icon={nativeIcon("radio")}
          accessibilityLabel="Your Radio"
          disabled={isOffline || yourRadioStarting}
          onPress={playYourRadio}
        >
          Your Radio
        </Stack.Toolbar.Button>
        {isShazamAvailable && (
          <Stack.Toolbar.Button
            icon={nativeIcon("identifySong")}
            accessibilityLabel="Identify song"
            onPress={shazamSheet.present}
          >
            Identify song
          </Stack.Toolbar.Button>
        )}
      </Stack.Toolbar>
      <ScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        // View All scrolls to a negative offset, where the expanded large
        // title rests on iOS.
        scrollToOverflowEnabled
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        onScrollEndDrag={checkCovers}
        onMomentumScrollEnd={checkCovers}
        scrollEventThrottle={100}
        onLayout={({ nativeEvent }) => {
          scrollMetrics.current.height = nativeEvent.layout.height;
          measureEnd();
        }}
        onContentSizeChange={(_width, height) => {
          scrollMetrics.current.content = height;
          measureEnd();
          checkCovers();
        }}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.contentContainer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.subtle}
          />
        }
      >
        <DiscoverTabs selected={tab} onSelect={selectTab} />
        <LazyCoversPage page={coversPage}>
          <DiscoverTabPanel active={tab === "forYou"}>
            <ForYouTab onShowNewReleases={showNewReleases} />
          </DiscoverTabPanel>
          {openedTabs.has("explore") ? (
            <DiscoverTabPanel active={tab === "explore"}>
              <ExploreTab />
            </DiscoverTabPanel>
          ) : null}
          {openedTabs.has("newReleases") ? (
            <DiscoverTabPanel active={tab === "newReleases"}>
              <NewReleasesTab
                when={releaseWindow}
                isGrid={releasesView.isGrid}
                numColumns={releasesView.numColumns}
                nearEnd={nearEnd && tab === "newReleases"}
              />
            </DiscoverTabPanel>
          ) : null}
          {openedTabs.has("trending") ? (
            <DiscoverTabPanel active={tab === "trending"}>
              <TrendingCharts active={tab === "trending"} />
            </DiscoverTabPanel>
          ) : null}
        </LazyCoversPage>
      </ScrollView>
      <ShazamSheet
        sheet={shazamSheet}
        onViewArtist={(mbid, name) => openArtist({ mbid, name })}
        onViewRelease={(params) =>
          router.push({ pathname: "/release/[mbid]", params })
        }
        onSearchManually={(q) =>
          router.push({
            pathname: "/results",
            params: { q, filter: "artists" },
          })
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  contentContainer: {
    paddingBottom: 32,
    gap: 12,
  },
});
