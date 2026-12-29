import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useSwipeToQueue } from "@/hooks/library/use-swipe-to-queue";
import { useColors } from "@/hooks/use-colors";

const ACTION_WIDTH = 96;

type Swipe = ReturnType<typeof useSwipeToQueue>;

const ACTIONS = {
  next: { icon: "playNext", label: "Play Next" },
  last: { icon: "addToQueue", label: "Add to Queue" },
} as const;

/**
 * A song's row that swipes right to play it next and left to add it to the
 * queue. Without `onQueue` it doesn't swipe; screen readers use the ⋯ sheet.
 */
export function SwipeToQueue({
  onQueue,
  rowKey,
  bleed = 0,
  children,
}: {
  onQueue: ((place: QueuePlace) => void) | null | undefined;
  /** The row's song, so a list reusing the row for another starts it closed. */
  rowKey: string;
  /** The list's margin either side of its rows, which the swipe's fill covers. */
  bleed?: number;
  children: ReactNode;
}) {
  if (!onQueue) return <>{children}</>;
  return (
    <SwipeableRow onQueue={onQueue} rowKey={rowKey} bleed={bleed}>
      {children}
    </SwipeableRow>
  );
}

function SwipeableRow({
  onQueue,
  rowKey,
  bleed,
  children,
}: {
  onQueue: (place: QueuePlace) => void;
  rowKey: string;
  bleed: number;
  children: ReactNode;
}) {
  const swipe = useSwipeToQueue(onQueue, {
    actionWidth: ACTION_WIDTH,
    rowKey,
    enabled: true,
  });
  const pan = usePanGesture(swipe.panConfig);

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        onLayout={swipe.onLayout}
        style={[
          styles.clip,
          bleed ? { marginHorizontal: -bleed, paddingHorizontal: bleed } : null,
        ]}
      >
        {swipe.engaged || swipe.open ? (
          <>
            <QueueAction place="next" swipe={swipe} />
            <QueueAction place="last" swipe={swipe} />
          </>
        ) : null}
        <Animated.View style={swipe.contentStyle}>
          {children}
          {/* Open, a tap anywhere on the row closes it. */}
          {swipe.open ? (
            <Pressable
              onPress={swipe.close}
              onLongPress={swipe.close}
              style={StyleSheet.absoluteFill}
              accessible={false}
            />
          ) : null}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Fills only what the row has slid off, with the button against the row's
 * edge, so it follows the row out on a long swipe.
 */
function QueueAction({ place, swipe }: { place: QueuePlace; swipe: Swipe }) {
  const colors = useColors();
  const { icon, label } = ACTIONS[place];
  const isPlayNext = place === "next";

  return (
    <Animated.View
      style={[
        styles.fill,
        isPlayNext ? styles.nextFill : styles.lastFill,
        { backgroundColor: colors.brand },
        isPlayNext ? swipe.nextFillStyle : swipe.lastFillStyle,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Pressable
        onPress={() => swipe.queueFromButton(place)}
        style={styles.action}
      >
        <Animated.View
          style={isPlayNext ? swipe.nextIconStyle : swipe.lastIconStyle}
        >
          <AppIcon name={icon} size={22} color={colors.buttonPrimaryText} />
        </Animated.View>
        <Text
          variant="caption"
          numberOfLines={1}
          style={[styles.label, { color: colors.buttonPrimaryText }]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    flexDirection: "row",
    overflow: "hidden",
  },
  nextFill: {
    left: 0,
    justifyContent: "flex-end",
  },
  lastFill: {
    right: 0,
    justifyContent: "flex-start",
  },
  action: {
    width: ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  label: {
    ...Fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
  },
});
