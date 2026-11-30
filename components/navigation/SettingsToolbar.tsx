import { Stack } from "expo-router";
import { nativeIcon } from "@/constants/icons";
import { useOpenSettings } from "@/hooks/use-open-settings";

/**
 * The person button that opens Settings, on the left of each tab's first
 * screen: a native search button always takes the far right.
 */
export function SettingsToolbar() {
  const openSettings = useOpenSettings();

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
