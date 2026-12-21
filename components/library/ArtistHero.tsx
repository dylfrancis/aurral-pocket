import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon } from "@/components/ui/AppIcon";
import { CircleButton } from "@/components/ui/CircleButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { PlayRowSkeleton } from "@/components/ui/PlayRowSkeleton";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "./CoverArtImage";
import { Fonts, Radius } from "@/constants/theme";
import { IS_IOS } from "@/constants/platform";
import { formatCompactCount } from "@/lib/discover/trending-format";
import type { Artist } from "@/lib/types/library";
import { useArtistPhotoHeight } from "@/hooks/use-artist-photo-height";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

const CAPSULE_PLACEHOLDER = { width: 196, height: 28 };

type ArtistHeroProps = {
  artist: Pick<Artist, "mbid" | "artistName" | "coverUrl">;
  /** The artist's `coverUrl` is still loading. */
  coverPending?: boolean;
  /** Shown under the name. Omitted while the artist loads or with no count. */
  listeners?: number | null;
  /** Shown under the name in place of the listeners. */
  note?: string;
  scrollY?: SharedValue<number>;
  refreshing?: boolean;
  inLibrary: boolean | undefined;
  onAddPress?: () => void;
  /** Library artists only: the In Library capsule. */
  libraryControl?: ReactNode;
  /** Library artists only: Play and Shuffle for all of the artist's tracks. */
  play?: { disabled: boolean; onPlay: () => void; onShuffle: () => void };
  /** Library artists only. Omit when the artist can't be favorited. */
  favorite?: { active: boolean; onToggle: () => void };
};

export function ArtistHero({
  artist,
  coverPending,
  listeners,
  note,
  scrollY,
  refreshing,
  inLibrary,
  onAddPress,
  libraryControl,
  play,
  favorite,
}: ArtistHeroProps) {
  const colors = useColors();
  // The photo spans the window, under the side rail; the name and buttons
  // stay beside it.
  const { width } = useWindowDimensions();
  const photoHeight = useArtistPhotoHeight();
  const sidePadding = useSidePadding();
  const caption =
    note ??
    (listeners
      ? `${formatCompactCount(listeners)} ${listeners === 1 ? "listener" : "listeners"}`
      : null);

  const backgroundStyle = useAnimatedStyle(() => {
    const offset = scrollY?.value ?? 0;
    if (offset >= 0) return {};
    const scale = 1 + Math.abs(offset) / photoHeight;
    return {
      transform: [{ scale }, { translateY: offset / 2 }],
    };
  });

  return (
    <View style={[styles.container, { width, minHeight: photoHeight }]}>
      <Animated.View style={[styles.background, backgroundStyle]}>
        <CoverArtImage
          type="artist"
          mbid={artist.mbid}
          coverUrl={artist.coverUrl}
          coverPending={coverPending}
          size={photoHeight}
          style={{ width }}
          borderRadius={0}
          blurRadius={25}
          // The round photo in front has the placeholder's icon.
          fallback={
            <View
              style={{
                width,
                height: photoHeight,
                backgroundColor: colors.card,
              }}
            />
          }
        />
      </Animated.View>
      {refreshing && (
        <View style={styles.refreshIndicator}>
          <ActivityIndicator size="small" color="#fff" />
        </View>
      )}
      <LinearGradient
        colors={["transparent", colors.background]}
        style={[styles.gradient, { height: photoHeight }]}
      />
      <View
        style={[
          styles.foreground,
          inLibrary !== false && styles.foregroundPlay,
          sidePadding,
        ]}
      >
        <View
          style={IS_IOS ? { height: photoHeight - 300 } : styles.spacerAndroid}
        />
        <CoverArtImage
          type="artist"
          mbid={artist.mbid}
          coverUrl={artist.coverUrl}
          coverPending={coverPending}
          size={200}
        />
        <View style={styles.nameBlock}>
          <Text variant="title" style={styles.name}>
            {artist.artistName}
          </Text>
          {caption ? (
            <Text variant="caption" style={{ color: colors.subtle }}>
              {caption}
            </Text>
          ) : null}
        </View>
        {inLibrary === undefined ? (
          // A Library artist's capsule and Play row, the likelier case.
          <>
            <Skeleton
              width={CAPSULE_PLACEHOLDER.width}
              height={CAPSULE_PLACEHOLDER.height}
              borderRadius={Radius.round}
            />
            <PlayRowSkeleton />
          </>
        ) : inLibrary ? (
          <>
            {libraryControl}
            {play && (
              <PlayRow
                title={artist.artistName}
                disabled={play.disabled}
                onPlay={play.onPlay}
                onShuffle={play.onShuffle}
              >
                {/* An artist that can't be favorited gets Play and Shuffle
                    pills. */}
                {favorite ? (
                  <CircleButton
                    icon={favorite.active ? "favorited" : "favorite"}
                    size={PLAY_ROW_HEIGHT}
                    accessibilityLabel={
                      favorite.active
                        ? `Remove ${artist.artistName} from favorites`
                        : `Add ${artist.artistName} to favorites`
                    }
                    onPress={favorite.onToggle}
                  />
                ) : null}
              </PlayRow>
            )}
          </>
        ) : (
          onAddPress && (
            <Pressable
              onPress={onAddPress}
              style={({ pressed }) => [
                styles.addButton,
                { backgroundColor: colors.brand, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <AppIcon
                name="addToLibrary"
                size={18}
                color={colors.buttonPrimaryText}
              />
              <Text
                variant="body"
                style={[
                  styles.addButtonText,
                  { color: colors.buttonPrimaryText },
                ]}
              >
                Add to Library
              </Text>
            </Pressable>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
  },
  background: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  gradient: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  foreground: {
    alignItems: "center",
    paddingBottom: 24,
    gap: 8,
  },
  // The Play row brings its own padding.
  foregroundPlay: {
    paddingBottom: 0,
  },
  spacerAndroid: {
    height: 16,
  },
  refreshIndicator: {
    position: "absolute",
    top: 48,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1,
  },
  nameBlock: {
    alignItems: "center",
    gap: 2,
  },
  name: {
    textAlign: "center",
    paddingHorizontal: 24,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 24,
  },
  addButtonText: {
    ...Fonts.semiBold,
  },
});
