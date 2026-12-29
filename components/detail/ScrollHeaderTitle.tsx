import { useState } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Stack } from "expo-router";

import { HAS_LIQUID_GLASS } from "@/constants/navigation";
import { Fonts } from "@/constants/theme";
import { useArtistPhotoHeight } from "@/hooks/use-artist-photo-height";
import { useColors } from "@/hooks/use-colors";

type ScrollHeaderTitleProps = {
  name: string;
  scrollY: SharedValue<number>;
  /**
   * The offset at which the hero's name has gone under the header. Defaults to
   * where a centered hero's has.
   */
  nameGoneAt?: number;
};

/**
 * Puts the page name in the nav bar once the hero name has scrolled under
 * it, on the detail pages that open with a hero: an artist, album, release or
 * playlist. It sets the screen's header title and draws nothing in the page
 * itself.
 */
export function ScrollHeaderTitle(props: ScrollHeaderTitleProps) {
  if (HAS_LIQUID_GLASS) {
    return <NativeScrollHeaderTitle {...props} />;
  }
  return (
    <Stack.Screen
      options={{
        headerTitle: () => <FadingHeaderTitle {...props} />,
      }}
    />
  );
}

/** The scroll offsets over which the header title comes in. */
function headerTitleRange(photoHeight: number, nameGoneAt?: number) {
  if (nameGoneAt !== undefined) {
    return { start: nameGoneAt - 24, end: nameGoneAt };
  }
  // Hero artist name sits at roughly photoHeight - 92px from top of scrollview.
  // Account for nav bar (~94px) so we trigger when it scrolls under the bar,
  // with extra vertical buffer so the hero title is clearly gone first.
  return { start: photoHeight - 140, end: photoHeight - 60 };
}

/**
 * Liquid Glass blurs the content under the bar only while the title is the
 * bar's own text. A custom title view leaves the rows sharp, and an empty
 * title drops the blur altogether. So the title is always the name, kept
 * transparent until the hero name has gone. It shows in one step: a fade
 * would update the native header on every frame.
 */
function NativeScrollHeaderTitle({
  name,
  scrollY,
  nameGoneAt,
}: ScrollHeaderTitleProps) {
  const colors = useColors();
  const { end } = headerTitleRange(useArtistPhotoHeight(), nameGoneAt);
  const [shown, setShown] = useState(false);

  useAnimatedReaction(
    () => scrollY.value >= end,
    (past, previous) => {
      if (past !== previous) scheduleOnRN(setShown, past);
    },
  );

  return (
    <Stack.Screen
      options={{
        headerTitle: name,
        headerTitleStyle: { color: shown ? colors.text : "transparent" },
      }}
    />
  );
}

/** The nav-bar title that fades in as the hero name scrolls under it. */
function FadingHeaderTitle({
  name,
  scrollY,
  nameGoneAt,
}: ScrollHeaderTitleProps) {
  const colors = useColors();
  const { start, end } = headerTitleRange(useArtistPhotoHeight(), nameGoneAt);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [start, end],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          scrollY.value,
          [start, end],
          [8, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  return (
    <Animated.Text
      numberOfLines={1}
      style={[styles.headerTitle, { color: colors.text }, animatedStyle]}
    >
      {name}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  headerTitle: {
    fontSize: 17,
    ...Fonts.semiBold,
  },
});
