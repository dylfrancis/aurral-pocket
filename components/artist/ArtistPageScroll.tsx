import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollHeaderTitle } from "@/components/detail/ScrollHeaderTitle";
import { HAS_LIQUID_GLASS } from "@/constants/navigation";
import { useHeroBleed } from "@/hooks/use-hero-bleed";
import { useSidePadding } from "@/hooks/use-side-insets";

/**
 * The artist page's scroll view, with the hero's photo under the header and
 * the side rail and the sections beside the rail. The artist's name moves into
 * the header as the hero scrolls away.
 */
export function ArtistPageScroll({
  artistName,
  hero,
  refreshControl,
  children,
}: {
  artistName: string;
  hero: (scrollY: SharedValue<number>) => ReactNode;
  refreshControl?: ComponentProps<typeof Animated.ScrollView>["refreshControl"];
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const sidePadding = useSidePadding();
  // With Liquid Glass the scroll view insets below the header, as the album
  // page does, and the hero bleeds back up under it. iOS then sees the page at
  // its top edge and leaves the photo unblurred until it scrolls. The offset
  // starts at minus the header's height, so the scroll position adds it back.
  const heroBleed = useHeroBleed();
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y + heroBleed;
    },
  });

  return (
    <>
      <ScrollHeaderTitle name={artistName} scrollY={scrollY} />
      <Animated.ScrollView
        contentInsetAdjustmentBehavior={
          HAS_LIQUID_GLASS ? "automatic" : undefined
        }
        contentContainerStyle={{
          // The automatic inset already clears the tab bar.
          paddingBottom: (HAS_LIQUID_GLASS ? 0 : insets.bottom) + 16,
        }}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        refreshControl={refreshControl}
      >
        <View style={{ marginTop: -heroBleed }}>{hero(scrollY)}</View>
        <View style={sidePadding}>{children}</View>
      </Animated.ScrollView>
    </>
  );
}
