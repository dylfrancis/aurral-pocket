import { useEffect, type ReactNode } from "react";
import { NativeTabs } from "expo-router/native-tabs";
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { TabColors } from "@/components/navigation/PageColors";
import { MiniPlayerAccessory } from "@/components/player/MiniPlayerAccessory";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { HAS_LIQUID_GLASS, TAB_BAR_BACKGROUND } from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";
import { Fonts } from "@/constants/theme";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useColors } from "@/hooks/use-colors";
import { useOpenOnFirstTab } from "@/hooks/use-open-on-first-tab";
import { useTabBarLayout } from "@/hooks/use-tab-bar";
import { useHasQueue } from "@/lib/player/player";
import { preloadPlaylistPlays } from "@/lib/playlist-plays";
import { TAB_GROUPS, searchIndex, shownTabs, type TabId } from "@/lib/tab-bar";

type Trigger = {
  group: string;
  label: string;
  sf: SFSymbol | { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
};

const SEARCH_TRIGGER: Trigger = {
  group: "(search)",
  label: "Search",
  sf: "magnifyingglass",
  md: "search",
};

const TAB_TRIGGERS: Record<TabId, Trigger> = {
  discover: {
    group: TAB_GROUPS.discover,
    label: "Discover",
    sf: "sparkles",
    md: "explore",
  },
  library: {
    group: TAB_GROUPS.library,
    label: "Library",
    sf: { default: "books.vertical", selected: "books.vertical.fill" },
    md: "library_books",
  },
  flow: {
    group: TAB_GROUPS.flow,
    label: "Flows",
    sf: "waveform",
    md: "graphic_eq",
  },
  activity: {
    group: TAB_GROUPS.activity,
    label: "Activity",
    sf: "clock.arrow.circlepath",
    md: "update",
  },
  favorites: {
    group: TAB_GROUPS.favorites,
    label: "Favorites",
    sf: { default: "heart", selected: "heart.fill" },
    md: "favorite",
  },
  playlists: {
    group: TAB_GROUPS.playlists,
    label: "Playlists",
    sf: "music.note.list",
    md: "library_music",
  },
  // "Recently Played" doesn't fit under a tab icon five across.
  recent: {
    group: TAB_GROUPS.recent,
    label: "Recent",
    sf: { default: "clock", selected: "clock.fill" },
    md: "history",
  },
  offline: {
    group: TAB_GROUPS.offline,
    label: "Offline",
    sf: { default: "arrow.down.circle", selected: "arrow.down.circle.fill" },
    md: "download_for_offline",
  },
};

// Every navigator takes this, but NativeTabs' types leave it out.
const TAB_LAYOUT = {
  screenLayout: ({ children }: { children: ReactNode }) => (
    <TabColors>{children}</TabColors>
  ),
};

export default function TabsLayout() {
  const { isUserResolved } = useAuth();
  const hasPermission = useHasPermission();
  const tabBar = useTabBarLayout();
  const colors = useColors();
  const hasQueue = useHasQueue();
  const tabs = shownTabs(tabBar.entries, hasPermission("accessPlaylists"));
  const firstTab = tabs[0];
  const isReady = isUserResolved && tabBar.hydrated;
  const isMovingToFirstTab = useOpenOnFirstTab(isReady ? firstTab : undefined);
  useEffect(preloadPlaylistPlays, []);

  // The tab set must be final on first render. A trigger whose `hidden` flag
  // flips after mount rebuilds the native tab bar, and on Android that
  // re-races the activity options menu that hosts the header search icon.
  // So a new set of tabs, from a permission or the Tab Bar setting, mounts a
  // new tab bar instead.
  if (!isReady || isMovingToFirstTab) {
    return <ScreenCenter loading />;
  }

  const triggers = tabs.map((id) => TAB_TRIGGERS[id]);
  triggers.splice(searchIndex(tabs.length, IS_IOS), 0, SEARCH_TRIGGER);

  return (
    <NativeTabs
      key={triggers.map((trigger) => trigger.group).join(",")}
      tintColor={colors.tabIconSelected}
      backgroundColor={colors.card}
      indicatorColor={colors.brandMuted}
      labelStyle={{ ...Fonts.medium, color: colors.tabIconDefault }}
      {...TAB_BAR_BACKGROUND}
      {...TAB_LAYOUT}
    >
      {/* iOS 26+ hosts the mini player in the tab bar's liquid glass
          accessory slot. Other platforms dock it per tab (MiniPlayerHost);
          the accessory only mounts while something is queued, so no empty
          glass capsule shows. */}
      {HAS_LIQUID_GLASS && hasQueue && (
        <NativeTabs.BottomAccessory>
          <MiniPlayerAccessory />
        </NativeTabs.BottomAccessory>
      )}
      {triggers.map((trigger) => (
        <NativeTabs.Trigger key={trigger.group} name={trigger.group}>
          <NativeTabs.Trigger.Icon sf={trigger.sf} md={trigger.md} />
          <NativeTabs.Trigger.Label>{trigger.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
