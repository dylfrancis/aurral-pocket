import { Stack } from "expo-router";
import { Button, Text } from "@expo/ui/jetpack-compose";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";
import type { SaveToolbarProps } from "./save-toolbar";

/**
 * Save on the right of the top bar, as a filled button in the brand's color.
 * Stack.Toolbar draws only icon buttons on Android, so this is the header's
 * own right side.
 */
export function SaveToolbar({
  disabled,
  onPress,
  label = "Save",
}: SaveToolbarProps) {
  const colors = useColors();
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <ThemedHost matchContents>
            <Button
              enabled={!disabled}
              onClick={onPress}
              colors={{
                containerColor: colors.brand,
                contentColor: colors.buttonPrimaryText,
              }}
            >
              <Text
                color={colors.buttonPrimaryText}
                style={{ fontWeight: "600" }}
              >
                {label}
              </Text>
            </Button>
          </ThemedHost>
        ),
      }}
    />
  );
}
