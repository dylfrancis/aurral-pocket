import * as Haptics from "expo-haptics";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { LayoutChangeEvent } from "react-native";
import type { PanGestureConfig } from "react-native-gesture-handler";
import {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { BACK_SWIPE_STRIP } from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";

/**
 * How much of the row a swipe uncovers before letting go queues the song:
 * well past the open button, and short enough to reach without a flick.
 */
const FULL_SWIPE_SHARE = 0.35;
/** A flick this fast opens or closes the row at any length, in points per second. */
const FLICK_VELOCITY = 500;
/**
 * A flick counts as reaching where it would carry the row in this many
 * seconds: enough for a quick one to queue, while a gentle one only opens.
 */
const FLICK_CARRY_SECONDS = 0.1;
const ARMED_SCALE = 1.2;

const SETTLE = { duration: 300, dampingRatio: 1, overshootClamping: true };
const GROW = { duration: 120 };

const feelArmed = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
const feelDisarmed = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

/** The open row's close, run when another row opens or is swiped. */
let closeOpenRow: RefObject<() => void> | null = null;

type SwipeOptions = {
  /** How far the row rests open, uncovering one action. */
  actionWidth: number;
  /** The row's song. A list that reuses the row for another starts it closed. */
  rowKey: string;
  enabled?: boolean;
};

/**
 * Swipe a song's row right to play it next, left to add it to the queue. A
 * short swipe rests open on a button; a long one or a flick queues on release.
 */
export function useSwipeToQueue(
  onQueue: (place: QueuePlace) => void,
  { actionWidth, rowKey, enabled = true }: SwipeOptions,
) {
  const offset = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const rowWidth = useSharedValue(0);
  const armed = useSharedValue(false);
  const iconScale = useSharedValue(1);
  // Open, a tap on the row closes it rather than playing the song. Kept per
  // song, so a reused row doesn't carry another song's open state.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = enabled && openKey === rowKey;
  // Swipe actions stay unmounted until the listener starts swiping this row,
  // avoiding two hidden Animated.Views + AppIcons + Text nodes per row in
  // every track list.
  const [engaged, setEngaged] = useState(false);
  const markEngaged = useCallback(() => setEngaged(true), []);

  const latest = useRef({ onQueue, rowKey });
  useLayoutEffect(() => {
    latest.current = { onQueue, rowKey };
  });
  const queue = useCallback(
    (place: QueuePlace) => latest.current.onQueue(place),
    [],
  );

  const closeThisRow = useRef<() => void>(() => {});
  const closeOtherRow = useCallback(() => {
    if (closeOpenRow && closeOpenRow !== closeThisRow) closeOpenRow.current();
  }, []);
  const markOpen = useCallback(
    (isOpen: boolean) => {
      setOpenKey(isOpen ? latest.current.rowKey : null);
      if (isOpen) {
        closeOtherRow();
        closeOpenRow = closeThisRow;
      } else if (closeOpenRow === closeThisRow) {
        closeOpenRow = null;
      }
    },
    [closeOtherRow],
  );

  const settle = useCallback(
    (to: number, velocity: number) => {
      "worklet";
      offset.set(withSpring(to, { ...SETTLE, velocity }));
      scheduleOnRN(markOpen, to !== 0);
    },
    [markOpen, offset],
  );
  const close = useCallback(() => settle(0, 0), [settle]);
  useLayoutEffect(() => {
    closeThisRow.current = close;
  }, [close]);

  // A list reusing this row for another song shows it closed, as does a song
  // that no longer has anything to queue.
  useLayoutEffect(() => {
    offset.set(0);
    armed.set(false);
    iconScale.set(1);
  }, [armed, enabled, iconScale, offset, rowKey]);
  useEffect(
    () => () => {
      if (closeOpenRow === closeThisRow) closeOpenRow = null;
    },
    [],
  );

  const panConfig = useMemo<PanGestureConfig>(
    () => ({
      enabled,
      // Sideways only, so the list still scrolls.
      activeOffsetX: [-10, 10],
      failOffsetY: [-10, 10],
      // A swipe from the left of the page goes back, as the screen's
      // gestureResponseDistance allows.
      hitSlop: IS_IOS ? { left: -BACK_SWIPE_STRIP } : undefined,
      onActivate: () => {
        "worklet";
        // Mid-spring, the swipe starts from where the row is.
        dragStart.set(offset.get());
        scheduleOnRN(markEngaged);
        scheduleOnRN(closeOtherRow);
      },
      onUpdate: (event) => {
        "worklet";
        const width = rowWidth.get();
        const draggedOffset = Math.max(
          -width,
          Math.min(width, dragStart.get() + event.translationX),
        );
        offset.set(draggedOffset);
        const pastFullSwipe =
          Math.abs(draggedOffset) > width * FULL_SWIPE_SHARE;
        if (pastFullSwipe === armed.get()) return;
        armed.set(pastFullSwipe);
        iconScale.set(withTiming(pastFullSwipe ? ARMED_SCALE : 1, GROW));
        scheduleOnRN(pastFullSwipe ? feelArmed : feelDisarmed);
      },
      onDeactivate: (event) => {
        "worklet";
        const wasArmed = armed.get();
        armed.set(false);
        iconScale.set(withTiming(1, GROW));
        const releaseOffset = offset.get();
        if (event.canceled || releaseOffset === 0) {
          settle(0, 0);
          return;
        }
        // 1 for the Play Next side, uncovered by a swipe right.
        const side = releaseOffset > 0 ? 1 : -1;
        const carried = releaseOffset + event.velocityX * FLICK_CARRY_SECONDS;
        // Once the haptic has said so, letting go queues the song.
        if (wasArmed || carried * side > rowWidth.get() * FULL_SWIPE_SHARE) {
          scheduleOnRN(queue, side > 0 ? "next" : "last");
          settle(0, 0);
          return;
        }
        const outward = event.velocityX * side;
        const opens =
          outward > FLICK_VELOCITY ||
          (outward >= -FLICK_VELOCITY &&
            releaseOffset * side > actionWidth / 2);
        settle(opens ? side * actionWidth : 0, event.velocityX);
      },
    }),
    [
      actionWidth,
      armed,
      closeOtherRow,
      dragStart,
      enabled,
      iconScale,
      markEngaged,
      offset,
      queue,
      rowWidth,
      settle,
    ],
  );

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => rowWidth.set(event.nativeEvent.layout.width),
    [rowWidth],
  );
  const queueFromButton = useCallback(
    (place: QueuePlace) => {
      queue(place);
      close();
    },
    [close, queue],
  );

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
  // Each fills only what the row has slid off.
  const nextFillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, offset.get()),
  }));
  const lastFillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, -offset.get()),
  }));
  const nextIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: offset.get() > 0 ? iconScale.get() : 1 }],
  }));
  const lastIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: offset.get() < 0 ? iconScale.get() : 1 }],
  }));

  return {
    panConfig,
    onLayout,
    contentStyle,
    nextFillStyle,
    lastFillStyle,
    nextIconStyle,
    lastIconStyle,
    open,
    engaged,
    close,
    queueFromButton,
  };
}
