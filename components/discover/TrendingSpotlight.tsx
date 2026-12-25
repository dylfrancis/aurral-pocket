import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { Card } from "@/components/ui/Card";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { Text } from "@/components/ui/Text";
import { Fonts, UNPLAYABLE_OPACITY } from "@/constants/theme";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import {
  editorialPlayerId,
  type EditorialTrackItem,
} from "@/lib/discover/editorial-queue";
import type { TrendingChartSong, TrendingSpotlight } from "@/lib/types/search";
import { useColors } from "@/hooks/use-colors";

const COVER_SIZE = 112;
const LINE_HEIGHT = 56;
const LINE_PAD = 6;

type Props = {
  item: EditorialTrackItem<TrendingChartSong>;
  spotlight: TrendingSpotlight | null;
  /** While Go to Album or Go to Artist looks the page up by name. */
  isLookingUpLink: boolean;
  onPress: () => void;
  /** Opens the song's sheet from ⋯ and from a long press. */
  onOpenActions: () => void;
};

/** The No. 1 song. A tap plays it, as a chart row does. */
export function TrendingSpotlightCard({
  item,
  spotlight,
  isLookingUpLink,
  onPress,
  onOpenActions,
}: Props) {
  const colors = useColors();
  const { track: song } = item;
  const { isPlaying, isLoading } = useTrackPlayback(editorialPlayerId(item));
  const isPreview = !song.owned;
  const { noPreview, orExplain } = useNoPreview(
    isPreview
      ? {
          artist: song.artistName,
          title: song.trackName,
          durationMs: song.durationMs,
        }
      : null,
  );

  return (
    <Card bordered style={styles.card}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`No. 1, ${song.trackName}, ${song.artistName}${isPreview ? ", preview" : ""}`}
          accessibilityValue={isPlaying ? { text: "Playing" } : undefined}
          onPress={() => orExplain(onPress)}
          onLongPress={onOpenActions}
          style={({ pressed }) => [
            styles.lead,
            noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
            pressed ? { opacity: 0.6 } : null,
          ]}
        >
          <CoverArtImage
            type="album"
            mbid=""
            coverUrl={song.largeArtworkUrl ?? song.artworkUrl}
            size={COVER_SIZE}
            borderRadius={10}
          />
          <View style={styles.body}>
            <Text
              variant="caption"
              style={[styles.eyebrow, { color: colors.brand }]}
            >
              No. 1
            </Text>
            <Text
              variant="body"
              numberOfLines={2}
              style={[
                styles.title,
                isPlaying ? { color: colors.brandStrong } : null,
              ]}
            >
              {song.trackName}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {song.artistName}
            </Text>
            {isPreview || isLoading || isLookingUpLink ? (
              <View style={styles.status}>
                {isPreview ? <PreviewTag /> : null}
                {isLoading || isLookingUpLink ? (
                  <ActivityIndicator size="small" color={colors.subtle} />
                ) : null}
              </View>
            ) : null}
          </View>
        </Pressable>
        <TrackMenuButton trackName={song.trackName} onPress={onOpenActions} />
      </View>
      {spotlight ? (
        <View style={[styles.trend, { borderTopColor: colors.separator }]}>
          <Text variant="body" style={styles.stat}>
            {spotlight.daysAtTop} {spotlight.daysAtTop === 1 ? "day" : "days"}{" "}
            <Text variant="caption">at No. 1</Text>
          </Text>
          <RankLine ranks={spotlight.ranks} />
          <Text variant="caption" style={styles.lineCaption}>
            Rank, last {spotlight.ranks.length} days
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function RankLine({ ranks }: { ranks: (number | null)[] }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);

  const chartedDays = ranks.filter((rank) => rank !== null).length;
  const bottomRank = Math.max(10, ...ranks.map((rank) => rank ?? 0));
  const x = (index: number) =>
    LINE_PAD + ((width - LINE_PAD * 2) * index) / Math.max(1, ranks.length - 1);
  const y = (rank: number) =>
    LINE_PAD + ((LINE_HEIGHT - LINE_PAD * 2) * (rank - 1)) / (bottomRank - 1);
  // A day off the chart breaks the line rather than bridging the gap.
  const path = ranks
    .map((rank, index) => {
      if (rank === null) return "";
      const command = index > 0 && ranks[index - 1] !== null ? "L" : "M";
      return `${command}${x(index).toFixed(1)},${y(rank).toFixed(1)}`;
    })
    .join(" ");
  const lastIndex = ranks.findLastIndex((rank) => rank !== null);
  const lastRank = lastIndex === -1 ? null : ranks[lastIndex];

  return (
    <View
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Charted ${chartedDays} of the last ${ranks.length} days`}
      style={styles.line}
    >
      {width > 0 ? (
        <Svg width={width} height={LINE_HEIGHT}>
          <Line
            x1={LINE_PAD}
            x2={width - LINE_PAD}
            y1={LINE_PAD}
            y2={LINE_PAD}
            stroke={colors.separator}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <Path
            d={path}
            stroke={colors.brand}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          {/* A day with no charted neighbour has no line to sit on. */}
          {ranks.map((rank, index) =>
            rank !== null &&
            index !== lastIndex &&
            ranks[index - 1] == null &&
            ranks[index + 1] == null ? (
              <Circle
                key={index}
                cx={x(index)}
                cy={y(rank)}
                r={2.5}
                fill={colors.brand}
              />
            ) : null,
          )}
          {lastRank !== null ? (
            <Circle
              cx={x(lastIndex)}
              cy={y(lastRank)}
              r={4}
              fill={colors.brand}
            />
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    gap: 12,
  },
  top: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  lead: {
    flex: 1,
    flexDirection: "row",
    gap: 14,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...Fonts.semiBold,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  title: {
    ...Fonts.semiBold,
    fontSize: 18,
    lineHeight: 23,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  trend: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 4,
  },
  stat: {
    ...Fonts.semiBold,
  },
  line: {
    height: LINE_HEIGHT,
  },
  lineCaption: {
    fontSize: 12,
  },
});
