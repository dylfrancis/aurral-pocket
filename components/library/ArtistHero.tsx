import { useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { PhotoStatusBar } from "@/components/artist/PhotoStatusBar";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import {
  PLAY_ROW_HEIGHT,
  PlayRow,
  wideRowStyles,
} from "@/components/ui/PlayRow";
import { PlayRowSkeleton } from "@/components/ui/PlayRowSkeleton";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "./CoverArtImage";
import { withAlpha, type HexColor } from "@/lib/color";
import { formatCompactCount } from "@/lib/discover/trending-format";
import type { Artist } from "@/lib/types/library";
import { useArtistPhotoHeight } from "@/hooks/use-artist-photo-height";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

/** Faces sit in a photo's upper half, so a cropped one keeps more of its top. */
const PHOTO_POSITION = { left: "50%", top: "30%" } as const;

/** How fast the photo scrolls away, next to the page. */
const PHOTO_DRIFT = 0.6;

/**
 * The photo's fade into the page: how far down it, and how much of the page's
 * color. Eased at both ends, as an even fade shows a line where it starts.
 */
const FADE = [
  [0.42, 0],
  [0.49, 0.05],
  [0.57, 0.17],
  [0.65, 0.38],
  [0.74, 0.62],
  [0.83, 0.82],
  [0.91, 0.95],
  [1, 1],
] as const;

type Stops<T> = [T, T, ...T[]];

/** `raised` moves the fade up by that part of the photo, for a taller name. */
const fadeLocations = (raised: number) =>
  FADE.map(([at]) => (at === 1 ? 1 : at - raised)) as unknown as Stops<number>;
const fadeColors = (page: HexColor) =>
  FADE.map(([, alpha]) => withAlpha(page, alpha)) as unknown as Stops<HexColor>;

/** Keeps the status bar readable over a white photo. */
const TOP_SHADE = {
  height: 130,
  colors: ["rgba(0,0,0,0.6)", "rgba(0,0,0,0.36)", "rgba(0,0,0,0)"],
  locations: [0, 0.45, 1],
} as const;

/** One large line for a short name, and smaller lines for a longer one. */
function nameLines(name: string) {
  const oneWord = !name.trim().includes(" ");
  if (oneWord || name.length <= 15) return { size: 50, lines: 1 };
  return { size: 42, lines: name.length <= 34 ? 2 : 3 };
}

type ArtistHeroProps = {
  artist: Pick<Artist, "mbid" | "artistName" | "coverUrl">;
  /** The artist's `coverUrl` is still loading. */
  coverPending?: boolean;
  /** Shown under the name. Omitted while the artist loads or with no count. */
  listeners?: number | null;
  /** Shown under the name in place of the listeners. */
  note?: string;
  scrollY?: SharedValue<number>;
  /** The photo starts at the top of the screen, behind the header. */
  underHeader?: boolean;
  refreshing?: boolean;
  inLibrary: boolean | undefined;
  onAddPress?: () => void;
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
  underHeader = false,
  refreshing,
  inLibrary,
  onAddPress,
  play,
  favorite,
}: ArtistHeroProps) {
  const colors = useColors();
  // The photo spans the window, under the side rail; the name and buttons
  // stay beside it.
  const { width } = useWindowDimensions();
  const photoHeight = useArtistPhotoHeight();
  const sidePadding = useSidePadding();
  const reduceMotion = useReducedMotion();
  const [photoShown, setPhotoShown] = useState(false);
  const caption =
    note ??
    (listeners
      ? `${formatCompactCount(listeners)} ${listeners === 1 ? "listener" : "listeners"}`
      : null);
  const { size: nameSize, lines } = nameLines(artist.artistName);
  const nameLineHeight = Math.round(nameSize * 1.08);

  // Pulled down, the photo grows to fill the gap above it.
  const frameStyle = useAnimatedStyle(() => {
    const pulled = Math.max(0, -(scrollY?.value ?? 0));
    return {
      transform: [
        { scale: 1 + pulled / photoHeight },
        { translateY: -pulled / 2 },
      ],
    };
  });
  // Scrolled up, it drifts and fades inside its frame, so the fade into the
  // page stays under the name.
  const photoStyle = useAnimatedStyle(() => {
    const scrolled = Math.max(0, scrollY?.value ?? 0);
    const faded = (scrolled / photoHeight - 0.15) / 0.75;
    return {
      opacity: 1 - Math.min(1, Math.max(0, faded)),
      transform: [
        { translateY: reduceMotion ? 0 : scrolled * (1 - PHOTO_DRIFT) },
      ],
    };
  });

  return (
    <View style={{ width }}>
      <Animated.View
        style={[styles.frame, { width, height: photoHeight }, frameStyle]}
      >
        <Animated.View style={photoStyle}>
          <CoverArtImage
            type="artist"
            mbid={artist.mbid}
            coverUrl={artist.coverUrl}
            coverPending={coverPending}
            size={photoHeight}
            style={{ width }}
            borderRadius={0}
            contentPosition={PHOTO_POSITION}
            onLoad={() => setPhotoShown(true)}
            fallback={
              <View
                style={[
                  styles.noPhoto,
                  { height: photoHeight, backgroundColor: colors.surfaceMid },
                ]}
              >
                <AppIcon name="song" size={88} color={colors.tertiary} />
              </View>
            }
          />
        </Animated.View>
        <LinearGradient
          colors={fadeColors(colors.background)}
          locations={fadeLocations(
            lines > 2 ? nameLineHeight / photoHeight : 0,
          )}
          style={StyleSheet.absoluteFill}
        />
        {underHeader && photoShown ? (
          <LinearGradient
            colors={TOP_SHADE.colors}
            locations={TOP_SHADE.locations}
            style={styles.topShade}
          />
        ) : null}
      </Animated.View>
      {underHeader && photoShown && scrollY ? (
        <PhotoStatusBar scrollY={scrollY} />
      ) : null}
      {refreshing && (
        <View style={styles.refreshIndicator}>
          <ActivityIndicator size="small" color="#fff" />
        </View>
      )}
      <View style={sidePadding}>
        <View style={[styles.nameArea, { minHeight: photoHeight }]}>
          <Text
            accessibilityRole="header"
            numberOfLines={lines}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            maxFontSizeMultiplier={1.2}
            style={[
              styles.name,
              {
                fontSize: nameSize,
                lineHeight: nameLineHeight,
                letterSpacing: nameSize * -0.022,
              },
            ]}
          >
            {artist.artistName}
          </Text>
        </View>
        {caption ? (
          <Text style={[styles.caption, { color: colors.subtle }]}>
            {caption}
          </Text>
        ) : null}
        {inLibrary === undefined ? (
          // A Library artist's Play row, the likelier case.
          <PlayRowSkeleton />
        ) : inLibrary ? (
          play && (
            <PlayRow
              wide
              title={artist.artistName}
              disabled={play.disabled}
              onPlay={play.onPlay}
              onShuffle={play.onShuffle}
            >
              {favorite ? (
                <IconButton
                  variant="tinted"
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
          )
        ) : (
          onAddPress && (
            <View style={wideRowStyles.row}>
              <Button
                icon="addToLibrary"
                title="Add to Library"
                onPress={onAddPress}
              />
            </View>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: "absolute",
    top: 0,
    left: 0,
    overflow: "hidden",
  },
  noPhoto: {
    alignItems: "center",
    justifyContent: "center",
  },
  topShade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: TOP_SHADE.height,
  },
  refreshIndicator: {
    position: "absolute",
    top: 48,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1,
  },
  nameArea: {
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  name: {
    fontWeight: "800",
  },
  caption: {
    paddingHorizontal: 16,
    lineHeight: 20,
  },
});
