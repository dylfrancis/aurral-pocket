// Stands in for the native switch, for
// `jest.mock("@/components/settings/SettingsSwitch", () => require("@/test-support/settings-switch"))`.
// Jest has no SwiftUI or Compose, so a press reports the other value.
import { Pressable } from "react-native";
import type { SettingsSwitchProps } from "@/components/settings/settings-controls";

export function SettingsSwitch({
  value,
  onChange,
  disabled,
  accessibilityLabel,
}: SettingsSwitchProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
    />
  );
}
