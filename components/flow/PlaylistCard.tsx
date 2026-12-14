import { StyleSheet, View } from "react-native";
import { Card } from "@/components/ui/Card";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { Chip } from "@/components/ui/Chip";
import { CollectionArtwork } from "./CollectionArtwork";
import { SavedMark } from "@/components/offline/SavedMark";
import { Fonts } from "@/constants/theme";
import { describeFlowRecipe, trackTotal } from "@/lib/flow-format";
import type { Flow, PlaylistStats, SharedPlaylist } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

type Props = {
  playlist: SharedPlaylist;
  stats?: PlaylistStats;
  /** Shows how many tracks the server has ready. False where that isn't known, offline. */
  showProgress?: boolean;
  onPress: () => void;
};

function progressLabel(
  stats: PlaylistStats | undefined,
  target: number,
): string | null {
  if (target <= 0) return null;
  const done = Math.max(0, Math.min(stats?.done ?? 0, target));
  return `${done}/${target} ready`;
}

export function PlaylistCard({
  playlist,
  stats,
  showProgress = true,
  onPress,
}: Props) {
  const colors = useColors();
  const progress = showProgress
    ? progressLabel(stats, playlist.trackCount)
    : null;

  return (
    <Card onPress={onPress} bordered pressedOpacity={0.85} style={styles.card}>
      <CollectionArtwork
        collection={playlist}
        kind="playlist"
        stats={stats}
        size={60}
        radius={10}
      />
      <View style={styles.body}>
        <Text
          variant="subtitle"
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {playlist.name}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {playlist.trackCount} track{playlist.trackCount === 1 ? "" : "s"}
          {playlist.sourceName ? ` · from ${playlist.sourceName}` : ""}
        </Text>
        <View style={styles.chipRow}>
          <Chip label="Playlist" icon="playlist" variant="brand" />
          <SavedMark kind="playlist" id={playlist.id} size={16} />
          {progress ? (
            <View style={styles.progress}>
              <AppIcon name="download" size={14} color={colors.subtle} />
              <Text variant="caption">{progress}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

/** A flow with Show in Library on, as the Playlists list shows it. */
export function FlowPlaylistCard({
  flow,
  stats,
  onPress,
}: {
  flow: Flow;
  stats?: PlaylistStats;
  onPress: () => void;
}) {
  const colors = useColors();
  const count = stats?.total || flow.size;
  const progress = flow.enabled ? progressLabel(stats, count) : null;

  return (
    <Card onPress={onPress} bordered pressedOpacity={0.85} style={styles.card}>
      <CollectionArtwork
        collection={flow}
        kind="flow"
        stats={stats}
        size={60}
        radius={10}
      />
      <View style={styles.body}>
        <Text
          variant="subtitle"
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {flow.name}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {[flow.enabled ? trackTotal(count) : "Off", describeFlowRecipe(flow)]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        <View style={styles.chipRow}>
          <Chip label="Flow" icon="repeat" variant="brand" />
          {progress ? (
            <View style={styles.progress}>
              <AppIcon name="download" size={14} color={colors.subtle} />
              <Text variant="caption">{progress}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    padding: 12,
    gap: 12,
    alignItems: "center",
  },
  body: {
    flex: 1,
    gap: 4,
  },
  title: {
    ...Fonts.semiBold,
    fontSize: 17,
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
    flexWrap: "wrap",
  },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
