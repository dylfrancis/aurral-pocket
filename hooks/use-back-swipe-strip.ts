import { useNavigation } from "expo-router";
import { useLayoutEffect } from "react";
import { BACK_SWIPE_STRIP } from "@/constants/navigation";

/**
 * On a page of swipeable song rows, Back takes only swipes that start at the
 * left. iOS 26 otherwise goes back from anywhere, taking the rows' right swipe.
 */
export function useBackSwipeStrip() {
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      gestureResponseDistance: { end: BACK_SWIPE_STRIP },
    });
  }, [navigation]);
}
