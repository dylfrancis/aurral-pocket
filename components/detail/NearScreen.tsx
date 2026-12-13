import { useCallback, useState, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";
import Animated, {
  measure,
  useAnimatedReaction,
  useAnimatedRef,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

/** How far below the screen's edge a view counts as near, as on the web. */
const NEAR_MARGIN = 240;

/**
 * Renders `children(near)`: `near` turns true, and stays, once the view comes
 * within NEAR_MARGIN of the screen's bottom. A `display: none` view never does.
 */
export function NearScreen({
  scrollY,
  contentHeight,
  children,
}: {
  /** The page's scroll offset, which `useDetailScroll` gives. */
  scrollY: SharedValue<number>;
  /**
   * The list's content height. Content above that shrinks moves the view up
   * with no scroll, and no layout of its own.
   */
  contentHeight: SharedValue<number>;
  children: (near: boolean) => ReactNode;
}) {
  const ref = useAnimatedRef<Animated.View>();
  const reach = useWindowDimensions().height + NEAR_MARGIN;
  // Measuring before the first layout finds nothing to measure.
  const laidOut = useSharedValue(false);
  const seen = useSharedValue(false);
  const [near, setNear] = useState(false);

  const check = useCallback(() => {
    "worklet";
    if (seen.get() || !laidOut.get()) return;
    const box = measure(ref);
    if (box && box.height > 0 && box.pageY < reach) {
      seen.set(true);
      scheduleOnRN(setNear, true);
    }
  }, [ref, reach, seen, laidOut]);

  useAnimatedReaction(() => [scrollY.get(), contentHeight.get()], check, [
    check,
  ]);

  const onLayout = useCallback(() => {
    scheduleOnUI(() => {
      "worklet";
      laidOut.set(true);
      check();
    });
  }, [laidOut, check]);

  return (
    <Animated.View ref={ref} onLayout={onLayout}>
      {children(near)}
    </Animated.View>
  );
}
