import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";

/** One row of an actions sheet: an icon and what it does. */
export function SheetAction({
  icon,
  label,
  detail,
  onPress,
  disabled = false,
  pending = false,
  destructive = false,
  checked = false,
}: {
  icon: IconKey;
  label: string;
  detail?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Running, for a sheet that stays up until it's done: a spinner, no taps. */
  pending?: boolean;
  destructive?: boolean;
  /** Marks a setting that's on, which a tap turns off. */
  checked?: boolean;
}) {
  const colors = useColors();
  const inactive = disabled || pending;
  const color = inactive
    ? colors.subtle
    : destructive
      ? colors.error
      : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        disabled: inactive,
        busy: pending || undefined,
        // Read out as selected, as a ticked item in a native menu is.
        selected: checked || undefined,
      }}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {pending ? (
        // Small is the icon's 20pt.
        <ActivityIndicator size="small" color={color} />
      ) : (
        <AppIcon name={icon} size={20} color={color} />
      )}
      <View style={styles.label}>
        <Text variant="body" style={{ color }}>
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {checked ? <AppIcon name="check" size={20} color={colors.brand} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  label: {
    flex: 1,
    // A sheet measures its rows before it has a width, and with flex alone
    // the text keeps that first, full width and runs past the row's end.
    flexShrink: 1,
  },
});
