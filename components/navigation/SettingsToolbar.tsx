import { Stack } from "expo-router";
import { nativeIcon } from "@/constants/icons";
import { useIsFirstScreen } from "@/hooks/use-is-first-screen";
import { useOpenSettings } from "@/hooks/use-open-settings";

/**
 * The person button that opens Settings, on the left of each tab's first
 * screen: a native search button always takes the far right. A screen pushed
 * above another keeps its back button there instead.
 */
export function SettingsToolbar() {
  const openSettings = useOpenSettings();
  const isFirstScreen = useIsFirstScreen();

  if (!isFirstScreen) return null;
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button
        icon={nativeIcon("account")}
        accessibilityLabel="Settings"
        onPress={openSettings}
      >
        Settings
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}
