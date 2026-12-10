import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { AppIcon } from "@/components/ui/AppIcon";
import { MediaRow } from "@/components/ui/MediaRow";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";
import type { ShazamHistoryEntry } from "@/lib/shazam/history";

const ARTWORK_SIZE = 56;

export function ShazamHistoryRow({
  entry,
  whenIdentified,
  onPress,
}: {
  entry: ShazamHistoryEntry;
  /** Formatted for its list: a time under a day heading, else the day. */
  whenIdentified: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const { match } = entry;
  const credit = [match.artist, match.album].filter(Boolean).join(" · ");

  return (
    <MediaRow
      title={match.title}
      subtitle={credit || undefined}
      showChevron={false}
      onPress={onPress}
      image={
        match.artworkUrl ? (
          <Image
            source={{ uri: match.artworkUrl }}
            style={[styles.artwork, { backgroundColor: colors.card }]}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <View
            style={[
              styles.artwork,
              styles.artworkPlaceholder,
              { backgroundColor: colors.card },
            ]}
          >
            <AppIcon name="song" size={22} color={colors.subtle} />
          </View>
        )
      }
      trailing={
        <Text variant="caption" style={{ color: colors.subtle }}>
          {whenIdentified}
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  artwork: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 6,
  },
  artworkPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
});
