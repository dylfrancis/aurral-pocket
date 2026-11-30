import * as Haptics from "expo-haptics";
import { useCallback, useMemo, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { PanGestureConfig } from "react-native-gesture-handler";
import {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/** How much of the row a swipe uncovers before letting go removes it. */
const FULL_SWIPE_SHARE = 0.5;
/** A flick this fast opens or closes the row at any length, in points per second. */
const FLICK_VELOCITY = 500;
/**
 * A flick counts as reaching where it would carry the row in this many
 * seconds, so a quick one past halfway removes the song as a long drag does.
 */
const FLICK_CARRY_SECONDS = 0.15;

const SETTLE = { duration: 300, dampingRatio: 1, overshootClamping: true };
/**
 * Timed, not sprung, so the row is gone the moment it reads as gone: a spring
 * creeps the last fraction of a point before it reports the end.
 */
const SLIDE_OFF_MS = 200;
/** A flick carries the row off faster, but never in a blink. */
const FASTEST_SLIDE_OFF_MS = 80;
const SLIDE_OFF_EASING = Easing.bezier(0.33, 1, 0.68, 1);
const COLLAPSE = { duration: 220, easing: Easing.bezier(0.65, 0, 0.35, 1) };

const feelArmed = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
const feelDisarmed = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

type SwipeOptions = {
  /** How far the row rests open, uncovering its action. */
  actionWidth: number;
  /** Off, a swipe doesn't start, as while the row is held for a drag. */
  enabled?: boolean;
};

/**
 * Swipe a row left to uncover its action, as in iOS's own lists. Short of
 * halfway it rests open on the action; past it, with a heavy tap, or on a
 * flick that would carry it there, letting go slides the row off, collapses
 * it, and then calls `onRemove`. `remove` does the same from the action, and
 * `removeInPlace` collapses the row where it is, for a remove from elsewhere.
 * `panConfig` and `rowStyle` go on the row, `contentStyle` on what slides,
 * `fillStyle` on the action behind it, which fills what the row has uncovered.
 */
export function useSwipeToRemove(
  onRemove: () => void,
  { actionWidth, enabled = true }: SwipeOptions,
) {
  const reduceMotion = useReducedMotion();
  const offset = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const rowWidth = useSharedValue(0);
  const rowHeight = useSharedValue(0);
  // How much of its height the row still takes up, 1 until it collapses.
  const shownHeight = useSharedValue(1);
  const armed = useSharedValue(false);
  // Once it's going, the row takes no more swipes.
  const leaving = useSharedValue(false);
  // Open, a tap on the row closes it rather than playing the song.
  const [open, setOpen] = useState(false);

  const settle = useCallback(
    (to: number, velocity: number) => {
      "worklet";
      offset.set(withSpring(to, { ...SETTLE, velocity }));
      scheduleOnRN(setOpen, to !== 0);
    },
    [offset],
  );

  // The row shrinks away with the rows below following it up, all on the UI
  // thread. Only then is the song removed, so the queue's own work, however
  // long it takes, has nothing left to show.
  const collapse = useCallback(() => {
    "worklet";
    leaving.set(true);
    if (reduceMotion) {
      shownHeight.set(0);
      scheduleOnRN(onRemove);
      return;
    }
    shownHeight.set(
      withTiming(0, COLLAPSE, (finished) => {
        "worklet";
        if (finished) scheduleOnRN(onRemove);
      }),
    );
  }, [leaving, onRemove, reduceMotion, shownHeight]);

  // All the way off, then the row collapses.
  const slideOff = useCallback(
    (velocity: number) => {
      "worklet";
      leaving.set(true);
      const away = -rowWidth.get();
      if (reduceMotion) {
        offset.set(away);
        collapse();
        return;
      }
      const left = Math.abs(away - offset.get());
      const speed = Math.abs(velocity);
      const duration =
        speed > 0
          ? Math.min(
              SLIDE_OFF_MS,
              Math.max(FASTEST_SLIDE_OFF_MS, (left / speed) * 1000),
            )
          : SLIDE_OFF_MS;
      offset.set(
        withTiming(away, { duration, easing: SLIDE_OFF_EASING }, (finished) => {
          "worklet";
          if (finished) collapse();
        }),
      );
    },
    [collapse, leaving, offset, reduceMotion, rowWidth],
  );

  const panConfig = useMemo<PanGestureConfig>(
    () => ({
      enabled,
      // Sideways only, so the list still scrolls and drags up and down.
      activeOffsetX: [-10, 10],
      failOffsetY: [-10, 10],
      onActivate: () => {
        "worklet";
        // Mid-spring, the swipe starts from where the row is.
        dragStart.set(offset.get());
      },
      onUpdate: (event) => {
        "worklet";
        if (leaving.get()) return;
        const next = Math.min(0, dragStart.get() + event.translationX);
        offset.set(next);
        const past = -next > rowWidth.get() * FULL_SWIPE_SHARE;
        if (past === armed.get()) return;
        armed.set(past);
        scheduleOnRN(past ? feelArmed : feelDisarmed);
      },
      onDeactivate: (event) => {
        "worklet";
        if (leaving.get()) return;
        armed.set(false);
        const carried = offset.get() + event.velocityX * FLICK_CARRY_SECONDS;
        if (event.canceled) {
          settle(0, 0);
        } else if (-carried > rowWidth.get() * FULL_SWIPE_SHARE) {
          slideOff(event.velocityX);
        } else {
          const opens =
            event.velocityX < -FLICK_VELOCITY ||
            (event.velocityX <= FLICK_VELOCITY &&
              -offset.get() > actionWidth / 2);
          settle(opens ? -actionWidth : 0, event.velocityX);
        }
      },
    }),
    [
      actionWidth,
      armed,
      dragStart,
      enabled,
      leaving,
      offset,
      rowWidth,
      settle,
      slideOff,
    ],
  );

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      // Collapsing, the row reports its shrinking height; it keeps its own.
      if (leaving.get()) return;
      rowWidth.set(event.nativeEvent.layout.width);
      rowHeight.set(event.nativeEvent.layout.height);
    },
    [leaving, rowHeight, rowWidth],
  );
  const close = useCallback(() => settle(0, 0), [settle]);
  const remove = useCallback(() => {
    if (!leaving.get()) slideOff(0);
  }, [leaving, slideOff]);
  const removeInPlace = useCallback(() => {
    if (!leaving.get()) collapse();
  }, [collapse, leaving]);

  // Untouched until the row collapses, so it sizes itself as usual.
  const rowStyle = useAnimatedStyle(() => {
    const share = shownHeight.get();
    if (share === 1) return {};
    return { height: rowHeight.get() * share, opacity: share };
  });
  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, -offset.get()),
  }));

  return {
    panConfig,
    onLayout,
    rowStyle,
    contentStyle,
    fillStyle,
    open,
    close,
    remove,
    removeInPlace,
  };
}
