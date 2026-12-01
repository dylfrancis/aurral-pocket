import { MiniPlayerAccessory } from "@/components/player/MiniPlayerAccessory";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { HAS_LIQUID_GLASS, TAB_BAR_BACKGROUND } from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";
import { Colors, Fonts } from "@/constants/theme";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useHasQueue } from "@/lib/player/player";
import { NativeTabs } from "expo-router/native-tabs";

export default function TabsLayout() {
  const { isUserResolved } = useAuth();
  const hasPermission = useHasPermission();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const hasQueue = useHasQueue();

  // The tab set must be final on first render. A trigger whose `hidden` flag
  // flips after mount rebuilds the native tab bar, and on Android that
  // re-races the activity options menu that hosts the header search icon.
  // So permissions that change later mount a new tab bar instead.
  if (!isUserResolved) {
    return <ScreenCenter loading />;
  }
  const showsFlows = hasPermission("accessPlaylists");

  const searchTrigger = (
    <NativeTabs.Trigger name="(search)">
      <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>
  );

  return (
    <NativeTabs
      key={showsFlows ? "with-flows" : "without-flows"}
      tintColor={colors.tabIconSelected}
      backgroundColor={colors.card}
      indicatorColor={colors.brandMuted}
      labelStyle={{ ...Fonts.medium, color: colors.tabIconDefault }}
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
      <NativeTabs.Trigger name="(discover)">
        <NativeTabs.Trigger.Icon sf="sparkles" md="explore" />
        <NativeTabs.Trigger.Label>Discover</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(library)">
        <NativeTabs.Trigger.Icon
          sf={{ default: "books.vertical", selected: "books.vertical.fill" }}
          md="library_books"
        />
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Search sits where each platform puts it: last on iOS, in the
          middle of Android's bar. */}
      {!IS_IOS && searchTrigger}

      <NativeTabs.Trigger name="(flow)" hidden={!showsFlows}>
        <NativeTabs.Trigger.Icon sf="waveform" md="graphic_eq" />
        <NativeTabs.Trigger.Label>Flows</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(activity)">
        <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="update" />
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {IS_IOS && searchTrigger}
    </NativeTabs>
  );
}
