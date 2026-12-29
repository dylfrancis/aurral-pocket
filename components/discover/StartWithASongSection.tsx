import { useCallback } from "react";
import { PixelRatio, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import {
  TrackActionsSheet,
  useTrackActions,
} from "@/components/library/TrackActionsSheet";
import { AppIcon } from "@/components/ui/AppIcon";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import { useExplore } from "@/hooks/discover/use-explore";
import { useStartRadio } from "@/hooks/player/use-start-radio";
import { useColors } from "@/hooks/use-colors";
import { serverImageSource } from "@/lib/api/client";
import { radioSeedFor } from "@/lib/player/radio";
import {
  queueTrackContext,
  queueTracksToPlayerTracks,
} from "@/lib/player/track-item";
import type { ExploreSongPick } from "@/lib/types/explore";

const COVER_SIZE = 44;

function SongChip({
  pick,
  onOpenActions,
}: {
  pick: ExploreSongPick;
  onOpenActions: (pick: ExploreSongPick) => void;
}) {
  const colors = useColors();
  const startRadio = useStartRadio();
  const source = serverImageSource(
    pick.image ?? pick.track.artworkUrl,
    COVER_SIZE * PixelRatio.get(),
  );
  const start = () => {
    const [first] = queueTracksToPlayerTracks([pick.track]);
    if (!first) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    void startRadio({ seed: radioSeedFor([first]), label: pick.title }, first);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Start radio with ${pick.title} by ${pick.artist}`}
      onPress={start}
      onLongPress={() => onOpenActions(pick)}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.cover, { backgroundColor: colors.surfaceMid }]}>
        {source ? (
          <Image
            source={source}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : null}
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {pick.title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {pick.artist}
        </Text>
      </View>
      <AppIcon name="play" size={12} color={colors.subtle} />
    </Pressable>
  );
}

/**
 * Up to six songs from the Library. A tap plays one, then keeps going as a
 * radio station built from it. A long press opens the song's sheet.
 */
export function StartWithASongSection() {
  const { data } = useExplore();
  const actions = useTrackActions();
  const { openItem } = actions;
  const openActions = useCallback(
    ({ track, title }: ExploreSongPick) => {
      const [item] = queueTracksToPlayerTracks([track]);
      openItem(item ?? null, queueTrackContext(track, null), { title });
    },
    [openItem],
  );
  const songs = data?.songs ?? [];
  if (songs.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title="Start with a Song" />
      <View style={styles.grid}>
        {songs.map((pick) => (
          <SongChip
            key={pick.track.id}
            pick={pick}
            onOpenActions={openActions}
          />
        ))}
        {/* Keeps an odd last song at half width. */}
        {songs.length % 2 === 1 ? <View style={styles.spacer} /> : null}
      </View>
      <TrackActionsSheet target={actions.target} onClose={actions.close} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
  },
  chip: {
    flexBasis: "45%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 6,
    paddingRight: 10,
    borderRadius: Radius.compact - 3,
  },
  spacer: {
    flexBasis: "45%",
    flexGrow: 1,
  },
  cover: {
    width: COVER_SIZE,
    height: COVER_SIZE,
    borderRadius: 7,
    overflow: "hidden",
  },
  text: {
    flex: 1,
    flexShrink: 1,
  },
  title: {
    fontSize: 14,
    ...Fonts.semiBold,
  },
});
