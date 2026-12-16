import { StyleSheet, View } from "react-native";
import { formatTime } from "@/components/player/Scrubber";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import type { AlbumRowSection } from "@/lib/album-groups";
import { DiscHeading } from "./DiscHeading";

/**
 * What shows over a row of an album grouped by a plugin: its disc's name, a
 * group's heading, or "Other tracks" where tracks in no group follow one.
 */
export function AlbumSectionHeading({
  section,
  first,
}: {
  section: AlbumRowSection;
  first: boolean;
}) {
  if (section.kind === "disc") {
    return <DiscHeading title={section.title} first={first} />;
  }
  if (section.kind === "other") {
    return (
      <View style={[styles.heading, !first && styles.spaced]}>
        <SectionLabel>Other tracks</SectionLabel>
      </View>
    );
  }
  return (
    <AlbumGroupHeading
      group={section.group}
      durationMs={section.durationMs}
      first={first}
    />
  );
}

/**
 * A group's title, with its label above and detail below. The length shows
 * for a group of more than one track, as on the web.
 */
function AlbumGroupHeading({
  group,
  durationMs,
  first,
}: {
  group: Extract<AlbumRowSection, { kind: "group" }>["group"];
  durationMs: number;
  first: boolean;
}) {
  const colors = useColors();
  const length =
    group.tracks.length > 1 && durationMs > 0
      ? formatTime(durationMs / 1000)
      : null;
  return (
    <View
      style={[styles.heading, styles.group, !first && styles.spaced]}
      accessibilityRole="header"
    >
      {group.label ? (
        <Text variant="caption" style={{ color: colors.subtle }}>
          {group.label}
        </Text>
      ) : null}
      <View style={styles.line}>
        {/* A long title wraps rather than running off the screen. */}
        <Text style={styles.title}>{group.title}</Text>
        {length ? (
          <Text
            variant="caption"
            style={[styles.length, { color: colors.subtle }]}
          >
            {length}
          </Text>
        ) : null}
      </View>
      {group.detail ? (
        <Text variant="caption" style={{ color: colors.subtle }}>
          {group.detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    paddingHorizontal: 16,
  },
  group: {
    gap: 2,
    paddingVertical: 8,
  },
  spaced: {
    paddingTop: 20,
  },
  line: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 12,
  },
  title: {
    ...Fonts.semiBold,
    flexShrink: 1,
  },
  length: {
    fontVariant: ["tabular-nums"],
  },
});
