import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { CollectionArtwork } from "./CollectionArtwork";
import type { IconKey } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import {
  describeFlowRecipe,
  formatFlowSchedule,
  type FlowActivity,
} from "@/lib/flow-format";
import type { Flow, PlaylistStats } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

const COVER_SIZE = 56;

const ACTIVITY_ICONS: Partial<Record<FlowActivity["phase"], IconKey>> = {
  downloading: "download",
  queued: "time",
};

type Props = {
  flow: Flow;
  stats?: PlaylistStats;
  activity: FlowActivity | null;
  /** Another user's flow names its owner before the recipe. */
  owner: string | null;
  onPress: () => void;
};

/**
 * What a flow plays, then, in the web's order: what it's doing now, else Off,
 * else the tracks it couldn't get, else when it refreshes.
 */
export const FlowRow = React.memo(function FlowRow({
  flow,
  stats,
  activity,
  owner,
  onPress,
}: Props) {
  const colors = useColors();
  const missing = stats?.failed ?? 0;
  const recipe = [owner, describeFlowRecipe(flow)].filter(Boolean).join(" · ");

  const status = (() => {
    if (activity) {
      return (
        <View style={styles.statusLine}>
          <AppIcon
            name={ACTIVITY_ICONS[activity.phase] ?? "refresh"}
            size={13}
            color={colors.subtle}
          />
          <Text variant="caption" numberOfLines={1} style={styles.shrink}>
            {activity.message}
          </Text>
        </View>
      );
    }
    if (!flow.enabled) return <Text variant="caption">Off</Text>;
    if (missing > 0) {
      return (
        <Text variant="caption" style={{ color: colors.warning }}>
          {missing} missing
        </Text>
      );
    }
    const schedule = formatFlowSchedule(flow.scheduleDays, flow.scheduleTime);
    return schedule ? (
      <Text variant="caption" numberOfLines={1}>
        {schedule}
      </Text>
    ) : null;
  })();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.separator, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.body, !flow.enabled && styles.off]}>
        <CollectionArtwork
          collection={flow}
          kind="flow"
          stats={stats}
          size={COVER_SIZE}
          radius={6}
        />
        <View style={styles.meta}>
          <Text
            variant="body"
            numberOfLines={1}
            style={[styles.title, { color: colors.text }]}
          >
            {flow.name}
          </Text>
          {recipe ? (
            <Text
              variant="caption"
              numberOfLines={1}
              style={{ color: colors.subtle }}
            >
              {recipe}
            </Text>
          ) : null}
          {status}
        </View>
      </View>
      <AppIcon name="chevronForward" size={16} color={colors.subtle} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  off: {
    opacity: 0.5,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Fonts.medium,
  },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  shrink: {
    flexShrink: 1,
  },
});
