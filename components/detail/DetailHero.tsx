import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { CoverTintBackdrop } from "@/components/player/CoverTintBackdrop";
import { usePlayerColors } from "@/components/player/player-colors";
import { Text } from "@/components/ui/Text";
import { IS_IOS } from "@/constants/platform";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

/** The play row sits below the fade, on the plain background the brand green is made for. */
const HERO_FADE_STOPS = [0.35, 1] as const;

type DetailHeroProps = {
  artwork: ReactNode;
  name: string;
  /** The line under the name. Without `onPress` it opens nothing. */
  artist?: { name: string; onPress?: () => void };
  /**
   * The cover's color from useCoverTint, behind the hero and fading out at its
   * foot. It reaches out under the side rail, past the page's own padding.
   */
  tint?: string;
  /** The page's own lines, under the name and artist. */
  children?: ReactNode;
};

/**
 * The top of an album, release or playlist page: the cover, the name and the
 * artist, centered. It sits inside the page's side padding.
 */
export function DetailHero({
  artwork,
  name,
  artist,
  tint,
  children,
}: DetailHeroProps) {
  const colors = useColors();
  const playerColors = usePlayerColors();
  const { paddingLeft, paddingRight } = useSidePadding();
  const windowHeight = useWindowDimensions().height;
  // On a tint, the grey that holds its contrast there.
  const subtle = tint ? playerColors.subtle : colors.subtle;

  return (
    <View style={styles.hero}>
      {tint ? (
        <View
          style={[styles.tint, { left: -paddingLeft, right: -paddingRight }]}
        >
          <CoverTintBackdrop
            tint={tint}
            fadeStops={HERO_FADE_STOPS}
            // Above the hero: the page's top padding, the iOS header and the
            // room a pull-down opens.
            bleed={windowHeight}
            // Android's header can't ease, so the hero switches with it.
            animated={IS_IOS}
          />
        </View>
      ) : null}
      {artwork}
      <Text variant="title" style={styles.name}>
        {name}
      </Text>
      {artist ? (
        <Pressable
          onPress={artist.onPress}
          disabled={!artist.onPress}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="body" style={[styles.artist, { color: subtle }]}>
            {artist.name}
          </Text>
        </Pressable>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 8,
  },
  tint: {
    position: "absolute",
    top: 0,
    bottom: 0,
    pointerEvents: "none",
  },
  name: {
    textAlign: "center",
    marginTop: 8,
  },
  artist: {
    textAlign: "center",
    ...Fonts.medium,
  },
});
