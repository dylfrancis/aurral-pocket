import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";
import { useWaitingLink } from "@/lib/link-inbox";
import { serviceOf } from "@/lib/streaming-links";

/**
 * On the signed-out screens, while a link shared to Pocket waits: it opens
 * once someone signs in.
 */
export function WaitingLinkNote({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const url = useWaitingLink()?.url;
  if (!url) return null;
  const service = serviceOf(url);

  return (
    <View
      style={[styles.note, { backgroundColor: colors.brandMuted }, style]}
      accessibilityRole="text"
    >
      <AppIcon name="sharedLinks" size={16} color={colors.brandStrong} />
      <Text
        variant="caption"
        style={[styles.text, { color: colors.brandStrong }]}
      >
        {`Sign in to open the ${service ? `${service.name} ` : ""}link.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "stretch",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  text: {
    flex: 1,
  },
});
