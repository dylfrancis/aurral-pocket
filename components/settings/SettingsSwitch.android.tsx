import { Switch } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import type { SettingsSwitchProps } from "@/components/settings/settings-controls";
import { useColors } from "@/hooks/use-colors";

/**
 * Compose's switch, since the universal one draws a label it's given; TalkBack
 * gets the label alone. Its track isn't always the accent, which is what
 * Compose would draw.
 */
export function SettingsSwitch({
  value,
  onChange,
  accessibilityLabel,
  disabled,
}: SettingsSwitchProps) {
  const colors = useColors();
  return (
    <Switch
      value={value}
      onCheckedChange={onChange}
      enabled={!disabled}
      colors={{
        checkedTrackColor: colors.switchOn,
        checkedBorderColor: colors.switchOn,
        checkedThumbColor: colors.switchThumb,
      }}
      modifiers={
        accessibilityLabel
          ? [semantics({ contentDescription: accessibilityLabel })]
          : undefined
      }
    />
  );
}
