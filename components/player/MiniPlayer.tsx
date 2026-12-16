import { AppIcon } from "@/components/ui/AppIcon";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import {
  type LayoutNode,
  MINI_COVER_RADIUS,
  miniCoverHidden,
  openFromMiniPlayer,
} from "@/components/player/mini-player-cover";
import { deviceIcon } from "@/components/player/AurralDevices";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { MarqueeText } from "@/components/ui/MarqueeText";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useCoverColor } from "@/hooks/player/use-cover-color";
import { useSwipeToSkip } from "@/hooks/player/use-swipe-to-skip";
import {
  next,
  togglePlayback,
  useControlledDevice,
  useCurrentTrack,
  usePlaybackState,
  type ControlledDevice,
} from "@/lib/player/player";
import { useColors } from "@/hooks/use-colors";

type MiniPlayerProps = {
  /** Artwork and play/pause only, for the accessory's narrow inline slot. */
  compact?: boolean;
};

/** The row's side padding, which the sliding part runs out to. */
const ROW_PADDING = 12;

/**
 * The react-native-screens patch sends a tap in the gap between the iOS tab
 * bar accessory and the tab bar to the view with this nativeID, so it opens
 * the player instead of whatever row scrolls beneath the gap.
 */
const ACCESSORY_GAP_TARGET = "rns-tabs-bottom-accessory-gap-target";

/**
 * The mini player's content: artwork, title, play/pause. Tapping the row
 * opens the now-playing screen, and swiping it sideways skips. It reads the
 * player hooks itself — the iOS accessory renders two copies of it, so state
 * must live outside. It never reads progress, so a tick cannot re-render it.
 */
export function MiniPlayer({ compact = false }: MiniPlayerProps) {
  const colors = useColors();
  const router = useRouter();
  const track = useCurrentTrack();
  const state = usePlaybackState();
  const controlled = useControlledDevice();
  // Warms the cache, so the full player opens already tinted.
  useCoverColor(track);
  const [slideWidth, setSlideWidth] = useState(0);
  const swipe = useSwipeToSkip(track, { travel: slideWidth });
  const skipPan = usePanGesture(swipe.panConfig);
  const barRef = useRef<LayoutNode>(null);
  const coverRef = useRef<LayoutNode>(null);
  const coverStyle = useAnimatedStyle(() => ({
    opacity: miniCoverHidden.get() ? 0 : 1,
  }));

  if (!track) {
    return controlled ? (
      <IdleDevice device={controlled} compact={compact} />
    ) : null;
  }

  const isPlaying = state === "playing" || state === "buffering";
  const playingOnLabel = controlled ? ` Playing on ${controlled.name}.` : "";

  return (
    <GestureDetector gesture={skipPan}>
      <Pressable
        ref={barRef}
        nativeID={ACCESSORY_GAP_TARGET}
        onPress={() => {
          openFromMiniPlayer({ cover: coverRef, bar: barRef });
          router.push("/now-playing");
        }}
        accessibilityRole="button"
        accessibilityLabel={`${track.title} by ${track.artist}.${playingOnLabel} Open the player.`}
        style={styles.row}
      >
        {/* The slide is clipped at the bar's edge on one side and before
          the buttons on the other. */}
        <View
          style={[styles.slideClip, !compact && styles.slideClipFill]}
          onLayout={(event) => setSlideWidth(event.nativeEvent.layout.width)}
        >
          <Animated.View style={[styles.slide, swipe.style]}>
            <Animated.View style={coverStyle}>
              <View ref={coverRef} collapsable={false}>
                <PlayerArtwork
                  url={track.artwork}
                  coverPath={track.coverPath}
                  size={compact ? 32 : 40}
                  borderRadius={MINI_COVER_RADIUS}
                  onLoad={swipe.onCoverLoad}
                />
              </View>
            </Animated.View>
            {!compact && (
              <View style={styles.meta}>
                <MarqueeText
                  variant="body"
                  style={[Fonts.medium, { color: colors.text }]}
                >
                  {track.title}
                </MarqueeText>
                {controlled ? (
                  <DeviceLine device={controlled} />
                ) : (
                  <Text variant="caption" numberOfLines={1}>
                    {track.artist}
                  </Text>
                )}
              </View>
            )}
          </Animated.View>
        </View>
        <Pressable
          onPress={() => togglePlayback()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause" : "Play"}
          style={styles.control}
        >
          <AppIcon
            name={isPlaying ? "pause" : "play"}
            size={26}
            color={colors.text}
          />
        </Pressable>
        {!compact && (
          <Pressable
            onPress={() => next()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Next track"
            style={styles.control}
          >
            <AppIcon name="next" size={22} color={colors.text} />
          </Pressable>
        )}
      </Pressable>
    </GestureDetector>
  );
}

/**
 * Where the music plays while the phone controls another player, in green as
 * Spotify shows it, in place of the artist.
 */
function DeviceLine({ device }: { device: ControlledDevice }) {
  const colors = useColors();
  return (
    <View style={styles.deviceLine}>
      <AppIcon name={deviceIcon(device.kind)} size={12} color={colors.brand} />
      <Text
        variant="caption"
        numberOfLines={1}
        style={[styles.deviceName, { color: colors.brand }]}
      >
        {device.name}
      </Text>
    </View>
  );
}

/** A controlled player with nothing to play, so the bar still shows where. */
function IdleDevice({
  device,
  compact,
}: {
  device: ControlledDevice;
  compact: boolean;
}) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      nativeID={ACCESSORY_GAP_TARGET}
      onPress={() => router.push("/now-playing")}
      accessibilityRole="button"
      accessibilityLabel={`Nothing is playing on ${device.name}. Open the player.`}
      style={styles.row}
    >
      <View style={[styles.idleIcon, { backgroundColor: colors.tagFill }]}>
        <AppIcon
          name={deviceIcon(device.kind)}
          size={compact ? 18 : 22}
          color={colors.brand}
        />
      </View>
      {!compact && (
        <View style={styles.meta}>
          <Text
            variant="body"
            numberOfLines={1}
            style={[Fonts.medium, { color: colors.text }]}
          >
            Not Playing
          </Text>
          <DeviceLine device={device} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: ROW_PADDING,
    paddingVertical: 8,
  },
  slideClip: {
    overflow: "hidden",
    marginLeft: -ROW_PADDING,
    paddingLeft: ROW_PADDING,
  },
  slideClipFill: {
    flex: 1,
  },
  slide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  meta: {
    flex: 1,
    gap: 1,
  },
  deviceLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  deviceName: {
    flexShrink: 1,
  },
  idleIcon: {
    width: 40,
    height: 40,
    borderRadius: MINI_COVER_RADIUS,
    alignItems: "center",
    justifyContent: "center",
  },
  control: {
    width: 32,
    alignItems: "center",
    justifyContent: "center",
  },
});
