import MaskedViewClass from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import {
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from "react";
import {
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewProps,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";

// Its typings declare a class TypeScript 6 doesn't read as a React component.
const MaskedView = MaskedViewClass as unknown as ComponentType<
  ViewProps & { maskElement: ReactElement }
>;

const COPY_GAP = 48;
const POINTS_PER_SECOND = 30;
const START_PAUSE_MS = 2500;
const FADE_WIDTH = 24;
/** How long the text takes to cross a fade, so the left one eases in and out. */
const FADE_RAMP_MS = (FADE_WIDTH / POINTS_PER_SECOND) * 1000;

const HIDDEN_FROM_ACCESSIBILITY = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

type MarqueeTextProps = {
  children: string;
  variant?: ComponentProps<typeof Text>["variant"];
  style?: StyleProp<TextStyle>;
  align?: "center" | "start";
};

/**
 * One line that scrolls sideways when it doesn't fit, with a copy trailing
 * behind so the loop has no seam. It fades out at the right edge to show
 * there is more, and at the left edge too while it moves. With reduced
 * motion it truncates instead.
 */
export function MarqueeText({
  children,
  variant,
  style,
  align = "start",
}: MarqueeTextProps) {
  const reduceMotion = useReducedMotion();
  const [lineWidth, setLineWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const shouldScroll = !reduceMotion && lineWidth > 0 && textWidth > lineWidth;

  // Explicit widths keep each copy on one line inside a track wider than the
  // line itself.
  const copyWidth = Math.ceil(textWidth);
  const loopDistance = copyWidth + COPY_GAP;
  const loopDuration =
    START_PAUSE_MS + (loopDistance / POINTS_PER_SECOND) * 1000;
  const at = (ms: number) => `${((ms / loopDuration) * 100).toFixed(2)}%`;
  const pauseEnd = at(START_PAUSE_MS);

  return (
    <View
      style={styles.line}
      onLayout={(event) => setLineWidth(event.nativeEvent.layout.width)}
    >
      <View style={styles.measurer} {...HIDDEN_FROM_ACCESSIBILITY}>
        <Text
          variant={variant}
          style={style}
          numberOfLines={1}
          onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}
        >
          {children}
        </Text>
      </View>
      {shouldScroll ? (
        // A mask rather than a color overlay, so the fade works over the
        // see-through glass of the tab bar accessory. Keyed by the loop, so
        // a new length restarts the scroll and the left fade together.
        <MaskedView
          key={loopDistance}
          maskElement={
            <FadeMask
              loopDuration={loopDuration}
              pauseEnd={pauseEnd}
              fadedIn={at(START_PAUSE_MS + FADE_RAMP_MS)}
              fadingOut={at(loopDuration - FADE_RAMP_MS)}
            />
          }
        >
          <Animated.View
            style={[
              styles.track,
              {
                width: loopDistance + copyWidth,
                animationName: {
                  from: { transform: [{ translateX: 0 }] },
                  [pauseEnd]: { transform: [{ translateX: 0 }] },
                  to: { transform: [{ translateX: -loopDistance }] },
                },
                animationDuration: loopDuration,
                animationIterationCount: "infinite",
                animationTimingFunction: "linear",
              },
            ]}
          >
            <Text
              variant={variant}
              style={[style, { width: copyWidth }]}
              numberOfLines={1}
            >
              {children}
            </Text>
            <Text
              variant={variant}
              style={[style, { width: copyWidth, marginLeft: COPY_GAP }]}
              numberOfLines={1}
              {...HIDDEN_FROM_ACCESSIBILITY}
            >
              {children}
            </Text>
          </Animated.View>
        </MaskedView>
      ) : (
        <Text
          variant={variant}
          style={[style, align === "center" && styles.centered]}
          numberOfLines={1}
        >
          {children}
        </Text>
      )}
    </View>
  );
}

/**
 * Clear at the right edge, and at the left edge while the text moves: a solid
 * block covers the left fade through the pause, and eases off as the text
 * sets out and back on as it comes to rest.
 */
function FadeMask({
  loopDuration,
  pauseEnd,
  fadedIn,
  fadingOut,
}: {
  loopDuration: number;
  pauseEnd: string;
  fadedIn: string;
  fadingOut: string;
}) {
  return (
    <View style={styles.fadeMask}>
      <View style={styles.fadeEdge}>
        <LinearGradient
          colors={["transparent", "black"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.fadeSolid,
            {
              animationName: {
                from: { opacity: 1 },
                [pauseEnd]: { opacity: 1 },
                [fadedIn]: { opacity: 0 },
                [fadingOut]: { opacity: 0 },
                to: { opacity: 1 },
              },
              animationDuration: loopDuration,
              animationIterationCount: "infinite",
              animationTimingFunction: "linear",
            },
          ]}
        />
      </View>
      <View style={[styles.fadeSolid, styles.fadeMiddle]} />
      <LinearGradient
        colors={["black", "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.fadeEdge}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    alignSelf: "stretch",
    overflow: "hidden",
  },
  // Out of the flow and unbounded, so the text takes its natural width.
  measurer: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 10000,
    flexDirection: "row",
    opacity: 0,
  },
  track: {
    flexDirection: "row",
  },
  centered: {
    textAlign: "center",
  },
  fadeMask: {
    flex: 1,
    flexDirection: "row",
  },
  fadeSolid: {
    backgroundColor: "black",
  },
  fadeMiddle: {
    flex: 1,
  },
  fadeEdge: {
    width: FADE_WIDTH,
  },
});
