import {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IS_IOS } from "@/constants/platform";
import { useScrollHeaderHeight } from "@/hooks/use-scroll-header-height";

/**
 * A detail page's scroll view props, and how far it has scrolled from its top
 * for `ScrollHeaderTitle`. The automatic inset keeps the hero out from under
 * the bar, whose edge dimming would darken it even at rest, and clears the iOS
 * tab bar. It starts the iOS offset at minus the header's height, which
 * `scrollY` adds back. Android's header is opaque and the scroll view starts
 * below it.
 */
export function useDetailScroll() {
  const insets = useSafeAreaInsets();
  const headerHeight = useScrollHeaderHeight();
  const restingOffset = IS_IOS ? headerHeight : 0;
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y + restingOffset;
    },
  });
  return {
    scrollY,
    scrollProps: {
      onScroll,
      scrollEventThrottle: 16,
      contentInsetAdjustmentBehavior: "automatic" as const,
      contentContainerStyle: {
        paddingBottom: (IS_IOS ? 0 : insets.bottom) + 16,
      },
    },
  };
}
