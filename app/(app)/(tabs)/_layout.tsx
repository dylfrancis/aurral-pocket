import { useEffect, useRef, type ComponentProps } from "react";
import { LogBox } from "react-native";
import { useRouter, useSegments } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { MiniPlayerAccessory } from "@/components/player/MiniPlayerAccessory";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { HAS_LIQUID_GLASS, TAB_BAR_BACKGROUND } from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";
import { Colors, Fonts } from "@/constants/theme";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTabBarLayout } from "@/hooks/use-tab-bar";
import { useHasQueue } from "@/lib/player/player";
import {
  TAB_GROUPS,
  searchIndex,
  shownTabs,
  tabHomeHref,
  type TabId,
} from "@/lib/tab-bar";

// Signing in and switching accounts open the tabs with no path. Without an
// anchor the router then starts on the group with the shortest name, Flows.
export const unstable_settings = {
  anchor: TAB_GROUPS.discover,
};

/**
 * Android's Back leaves a tab for the bar's first one, not for the anchor,
 * which can sit anywhere in the bar or be left out. The router takes
 * "firstRoute", though NativeTabs' types don't list it.
 */
const BACK_TO_FIRST_TAB = { backBehavior: "firstRoute" } as object as Pick<
  ComponentProps<typeof NativeTabs>,
  "backBehavior"
>;
// In development the router warns that Back won't go to the anchor.
LogBox.ignoreLogs(["Non-stack navigators go back to the anchor only when"]);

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

export default function TabsLayout() {
  const { isUserResolved } = useAuth();
  const hasPermission = useHasPermission();
  const tabBar = useTabBarLayout();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const hasQueue = useHasQueue();
  const tabs = shownTabs(tabBar.entries, hasPermission("accessPlaylists"));
  const firstTab = tabs[0];
  const isReady = isUserResolved && tabBar.hydrated;
  useOpenOnFirstTab(isReady ? firstTab : undefined);

  // The tab set must be final on first render. A trigger whose `hidden` flag
  // flips after mount rebuilds the native tab bar, and on Android that
  // re-races the activity options menu that hosts the header search icon.
  // So a new set of tabs, from a permission or the Tab Bar setting, mounts a
  // new tab bar instead.
  if (!isReady) {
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
      {...BACK_TO_FIRST_TAB}
      {...TAB_BAR_BACKGROUND}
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

/**
 * The app opens on Discover, so a bar led by another tab moves to it
 * once. A link that opened the app elsewhere stays put.
 */
function useOpenOnFirstTab(firstTab: TabId | undefined) {
  const router = useRouter();
  const segments = useSegments();
  const launchHandled = useRef(false);
  const atDiscoverHome =
    segments.length === 3 && segments[2] === TAB_GROUPS.discover;

  useEffect(() => {
    if (!firstTab || launchHandled.current) return;
    launchHandled.current = true;
    if (firstTab !== "discover" && atDiscoverHome) {
      router.navigate(tabHomeHref(firstTab));
    }
  }, [firstTab, atDiscoverHome, router]);
}
