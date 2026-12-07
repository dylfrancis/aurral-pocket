import {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { IS_IOS } from "@/constants/platform";
import { useScrollHeaderHeight } from "@/hooks/use-scroll-header-height";

/**
 * How far a page has scrolled from its top, for `ScrollHeaderTitle`. Its
 * scroll view needs `contentInsetAdjustmentBehavior="automatic"`: iOS then
 * starts the offset at minus the header's height, which this adds back.
 * Android's header is opaque and the scroll view starts below it.
 */
export function usePageScroll() {
  const headerHeight = useScrollHeaderHeight();
  const restingOffset = IS_IOS ? headerHeight : 0;
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y + restingOffset;
    },
  });
  return { scrollY, scrollHandler };
}
