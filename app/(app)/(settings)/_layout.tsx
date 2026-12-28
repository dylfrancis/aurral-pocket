import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import {
  isListeningService,
  SERVICE_LABELS,
} from "@/components/settings/listening";
import {
  opaqueHeaderOptions,
  stackScreenOptions,
} from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";
import { useHeaderColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

export const unstable_settings = {
  anchor: "settings/index",
};

const PROFILE_TITLES: Record<string, string> = {
  cellular: "Cellular Settings",
  wifi: "Wi-Fi Settings",
  offline: "Offline Saves",
};

export default function SettingsLayout() {
  const colors = useHeaderColors();
  const sidePadding = useSidePadding();

  const stack = (
    <Stack
      screenOptions={{
        ...stackScreenOptions(colors, sidePadding),
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen
        name="settings/index"
        options={{ title: "Settings", headerLargeTitleEnabled: true }}
      />
      <Stack.Screen name="settings/account" options={{ title: "Account" }} />
      <Stack.Screen
        name="settings/listening/index"
        options={{ title: "Listening" }}
      />
      <Stack.Screen
        name="settings/listening/[service]"
        options={({ route }) => {
          const { service } = (route.params ?? {}) as { service?: string };
          return {
            title: isListeningService(service) ? SERVICE_LABELS[service] : "",
          };
        }}
      />
      <Stack.Screen
        name="settings/playback"
        options={{ title: "Playback and Storage" }}
      />
      <Stack.Screen
        name="settings/playback/[network]"
        options={({ route }) => ({
          title:
            PROFILE_TITLES[
              (route.params as { network?: string })?.network ?? ""
            ] ?? "Wi-Fi Settings",
        })}
      />
      <Stack.Screen
        name="settings/track-display"
        options={{ title: "Track Display", ...opaqueHeaderOptions(colors) }}
      />
      <Stack.Screen
        name="settings/appearance"
        options={{ title: "Appearance" }}
      />
      <Stack.Screen
        name="settings/appearance/theme"
        options={{ title: "Theme" }}
      />
      <Stack.Screen
        name="settings/appearance/accent"
        options={{ title: "Accent" }}
      />
      <Stack.Screen
        name="settings/tab-bar"
        options={{ title: "Tab Bar", ...opaqueHeaderOptions(colors) }}
      />
      <Stack.Screen
        name="settings/search"
        options={{ title: "Search", ...opaqueHeaderOptions(colors) }}
      />
      <Stack.Screen
        name="settings/artist-page"
        options={{ title: "Artist Page", ...opaqueHeaderOptions(colors) }}
      />
      <Stack.Screen
        name="settings/shared-links"
        options={{ title: "Shared Links" }}
      />
      <Stack.Screen
        name="settings/shazam-history"
        options={{ title: "Shazam History" }}
      />
      <Stack.Screen
        name="settings/open-links"
        options={{ title: "Open Links" }}
      />
      <Stack.Screen name="settings/flows" options={{ title: "Flows" }} />
      <Stack.Screen name="settings/server" options={{ title: "Server" }} />
      <Stack.Screen name="settings/about" options={{ title: "About" }} />
    </Stack>
  );

  // The iOS sheet covers the tabs and their mini player. Android opens
  // Settings above the tabs, so it docks its own.
  return IS_IOS ? stack : <MiniPlayerHost aboveTabs>{stack}</MiniPlayerHost>;
}
