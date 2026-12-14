import { Stack } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import type { SaveToolbarProps } from "./save-toolbar";

/** Save on the right of the bar, on Liquid Glass in the brand's tint. */
export function SaveToolbar({
  disabled,
  onPress,
  label = "Save",
}: SaveToolbarProps) {
  const colors = useColors();
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        variant="prominent"
        tintColor={colors.brand}
        style={{ color: colors.buttonPrimaryText, fontWeight: "600" }}
        disabled={disabled}
        onPress={onPress}
      >
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}
