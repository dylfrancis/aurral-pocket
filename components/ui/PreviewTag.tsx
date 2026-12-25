import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

/** On a song the Library doesn't have, which plays a preview of it. */
export function PreviewTag({
  color,
}: {
  /** For a background other than the theme's. */
  color?: string;
}) {
  const colors = useColors();
  const drawn = color ?? colors.subtle;

  return (
    <View style={[styles.tag, { borderColor: drawn }]}>
      <Text variant="caption" style={[styles.label, { color: drawn }]}>
        Preview
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.round,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  label: {
    ...Fonts.semiBold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
});
