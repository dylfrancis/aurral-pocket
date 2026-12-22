import { Pressable, StyleSheet, View } from "react-native";
import { SavedMark } from "@/components/offline/SavedMark";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { trackTotal } from "@/lib/flow-format";
import type { Flow, PlaylistStats, SharedPlaylist } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";
import { CollectionArtwork } from "./CollectionArtwork";

const MARK_SIZE = 13;

type Props = {
  stats?: PlaylistStats;
  onPress: () => void;
} & (
  | { kind: "playlist"; collection: SharedPlaylist }
  | { kind: "flow"; collection: Flow }
);

function captionFor({ kind, collection, stats }: Props): string {
  if (kind === "playlist") return trackTotal(collection.trackCount);
  if (!collection.enabled) return "Off";
  return trackTotal(stats?.total || collection.size);
}

/** A playlist or flow as a cover with its name and track count underneath. */
export function PlaylistGridCard(props: Props) {
  const { kind, collection, stats, onPress } = props;
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <CollectionArtwork
        collection={collection}
        kind={kind}
        stats={stats}
        size="fill"
        radius={10}
      />
      <View style={styles.info}>
        <Text variant="body" numberOfLines={1} style={styles.name}>
          {collection.name}
        </Text>
        <View style={styles.captionLine}>
          {kind === "flow" ? (
            <AppIcon
              name="repeat"
              size={MARK_SIZE}
              color={colors.subtle}
              accessibilityLabel="Flow"
            />
          ) : (
            <SavedMark kind="playlist" id={collection.id} size={MARK_SIZE} />
          )}
          <Text variant="caption" numberOfLines={1} style={styles.caption}>
            {captionFor(props)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  info: {
    paddingTop: 8,
    gap: 2,
  },
  name: {
    ...Fonts.semiBold,
  },
  captionLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  caption: {
    flexShrink: 1,
  },
});
