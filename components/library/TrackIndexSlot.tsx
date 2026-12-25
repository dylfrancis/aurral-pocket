import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { PlayingBars } from "@/components/library/PlayingBars";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { numberLines } from "@/lib/album-groups";

/**
 * The slot before a track's title: its number, or the equaliser while the
 * player is on it. One slot, not two columns, so titles never shift.
 */
export function TrackIndexSlot({
  number,
  highestNumber,
  numberWidth,
  isCurrent,
  isPlaying,
  isLoading = false,
}: {
  /**
   * Text, such as "II", from a plugin's album groups. A range such as
   * "XIII–XV" wraps after its dash.
   */
  number: number | string;
  /**
   * The list's highest number. Every row's slot is as wide as it, so the
   * covers and titles line up down the list.
   */
  highestNumber: number;
  /**
   * The width of the list's widest number line, from `NumberWidthProbe`, for
   * a list whose numbers aren't all digits. It sets the slot's width in place
   * of `highestNumber`.
   */
  numberWidth?: number;
  isCurrent: boolean;
  isPlaying: boolean;
  /** A preview can take Aurral a few seconds to find. */
  isLoading?: boolean;
}) {
  const colors = useColors();
  const numberStyle = [styles.number, { color: colors.subtle }];
  const label = isLoading ? (
    <ActivityIndicator size="small" color={colors.subtle} />
  ) : isCurrent ? (
    <PlayingBars animating={isPlaying} color={colors.brand} />
  ) : typeof number === "string" ? (
    // One line each. A range's dash follows its numeral, balanced by an
    // unseen one before it, so the numerals stay centered over each other
    // and the dash stays inside the slot, clear of the title.
    <View accessible accessibilityLabel={number} style={styles.lines}>
      {numberLines(number).map((line, index) => {
        const { numeral, dash } = splitDash(line);
        return (
          <View key={index} style={styles.line}>
            {dash ? (
              <Text
                variant="caption"
                style={[numberStyle, styles.hidden]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {dash}
              </Text>
            ) : null}
            <Text variant="caption" numberOfLines={1} style={numberStyle}>
              {numeral}
            </Text>
            {dash ? (
              <Text variant="caption" style={numberStyle}>
                {dash}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  ) : (
    <Text variant="caption" numberOfLines={1} style={numberStyle}>
      {number}
    </Text>
  );

  if (numberWidth !== undefined) {
    return <View style={[styles.slot, { width: numberWidth }]}>{label}</View>;
  }

  const digits = String(
    typeof number === "number"
      ? Math.max(number, highestNumber)
      : highestNumber,
  ).length;
  return (
    <View style={styles.slot}>
      {/* Unseen, it gives the slot its width. Tabular digits are all one
          width, so zeros as many as the highest number's digits are as wide
          as any number in the list, at any text size. */}
      <Text
        variant="caption"
        style={[styles.number, styles.sizer]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {"0".repeat(digits)}
      </Text>
      <View style={styles.content}>{label}</View>
    </View>
  );
}

/** A range's line, such as "XIII–", as its numeral and the dash after it. */
function splitDash(line: string): { numeral: string; dash: string } {
  const match = /^(.*?)([-–—])$/.exec(line);
  return match
    ? { numeral: match[1], dash: match[2] }
    : { numeral: line, dash: "" };
}

/**
 * Measures, unseen, the widest of a list's number lines, such as a plugin's
 * "XXIII–" and "XXIV", in the slot's own type, so it holds at any text size.
 * Roman numerals differ in width, so they're measured rather than counted. A
 * range's line holds its dash on both sides of the numeral, one unseen.
 */
export function NumberWidthProbe({
  lines,
  onWidth,
}: {
  lines: readonly string[];
  onWidth: (width: number) => void;
}) {
  const [numeralsWidth, setNumeralsWidth] = useState<number>();
  const [dashWidth, setDashWidth] = useState<number>();
  const split = lines.map(splitDash);
  const dash = split.find((line) => line.dash)?.dash;
  useEffect(() => {
    if (numeralsWidth === undefined) return;
    if (dash && dashWidth === undefined) return;
    onWidth(Math.ceil(numeralsWidth + (dash ? 2 * (dashWidth ?? 0) : 0)));
  }, [numeralsWidth, dashWidth, dash, onWidth]);
  return (
    <View
      style={styles.probe}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        variant="caption"
        style={styles.number}
        onLayout={(event) => setNumeralsWidth(event.nativeEvent.layout.width)}
      >
        {split.map((line) => line.numeral).join("\n")}
      </Text>
      {dash ? (
        <Text
          variant="caption"
          style={styles.number}
          onLayout={(event) => setDashWidth(event.nativeEvent.layout.width)}
        >
          {dash}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    // Two digits' room even in a shorter list; the bars sit in the same box.
    minWidth: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  sizer: {
    opacity: 0,
  },
  hidden: {
    opacity: 0,
  },
  content: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  number: {
    ...Fonts.medium,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  lines: {
    alignItems: "center",
  },
  line: {
    flexDirection: "row",
  },
  // Out of the layout, so it moves nothing, and sized by its own text alone.
  probe: {
    position: "absolute",
    // Each text at its own width, not stretched to the widest.
    alignItems: "flex-start",
    opacity: 0,
  },
});
