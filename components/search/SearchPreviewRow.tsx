import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

type SearchPreviewRowProps = {
  icon: IconKey;
  iconColor?: string;
  label: string;
  /** A button of its own, beside the row: a screen reader can't reach inside. */
  trailing?: React.ReactNode;
  onPress: () => void;
};

export const SearchPreviewRow = React.memo(function SearchPreviewRow({
  icon,
  iconColor,
  label,
  trailing,
  onPress,
}: SearchPreviewRowProps) {
  const colors = useColors();

  return (
    <View style={[styles.row, !!trailing && styles.withTrailing]}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.main,
          !!trailing && styles.besideTrailing,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <AppIcon name={icon} size={16} color={iconColor ?? colors.subtle} />
        <Text
          variant="body"
          numberOfLines={1}
          style={[styles.label, { color: colors.text }]}
        >
          {label}
        </Text>
        {trailing ? null : (
          <AppIcon name="forward" size={16} color={colors.subtle} />
        )}
      </Pressable>
      {trailing}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 12,
  },
  withTrailing: {
    paddingRight: 16,
  },
  besideTrailing: {
    paddingRight: 12,
  },
  label: {
    flex: 1,
    ...Fonts.medium,
  },
});
