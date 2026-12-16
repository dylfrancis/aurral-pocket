import type { ComponentProps } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { PlayShufflePills } from "@/components/ui/PlayRow";
import { SEARCH_BAR_BOTTOM_GAP } from "@/constants/navigation";

/** A list page's Play and Shuffle, inset to the list's edges. */
export function ListPlayRow({
  underSearchBar = false,
  style,
  ...play
}: ComponentProps<typeof PlayShufflePills> & {
  /** First under the header's search bar, which leaves its own space. */
  underSearchBar?: boolean;
  /** Overrides the row's padding, for a list whose next row brings its own. */
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.row, underSearchBar && styles.underSearchBar, style]}>
      <PlayShufflePills {...play} />
    </View>
  );
}

const ROW_PADDING = 16;

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 16,
    paddingVertical: ROW_PADDING,
  },
  underSearchBar: {
    paddingTop: ROW_PADDING - SEARCH_BAR_BOTTOM_GAP,
  },
});
