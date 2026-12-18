import type { StyleProp, TextStyle } from "react-native";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";

/**
 * A song's title in a list, green while the player is on the song. Every list
 * marks the playing song with it, so they all look alike.
 */
export function TrackTitle({
  title,
  isCurrent,
  style,
}: {
  title: string;
  /** From useTrackPlayback: true while paused too, not only while playing. */
  isCurrent: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const colors = useColors();
  return (
    <Text
      variant="body"
      numberOfLines={1}
      style={[style, isCurrent && { color: colors.brandStrong }]}
    >
      {title}
    </Text>
  );
}
