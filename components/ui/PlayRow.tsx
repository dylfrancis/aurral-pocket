import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";

export const PLAY_ROW_HEIGHT = 50;

/** The row's size is fixed, so much larger text would run out of a pill. */
const MAX_TEXT_SCALE = 1.15;

type PlayProps = {
  title: string;
  disabled?: boolean;
  onPlay: () => void;
  onShuffle: () => void;
};

/**
 * Shuffle, Play and the page's own action as round buttons around a Play
 * pill. With no action, such as an album that can't be favorited, Play and
 * Shuffle are two equal pills instead, so Play never sits beside an empty
 * slot. A `wide` row is always pills, with the action after them.
 */
export function PlayRow({
  children,
  wide = false,
  ...play
}: PlayProps & {
  /** The page's own action: a tinted IconButton the size of the row. */
  children?: ReactNode;
  /** Runs to the page's margins, for a page whose title starts at the left. */
  wide?: boolean;
}) {
  const { title, disabled, onPlay, onShuffle } = play;

  if (wide) {
    return (
      <View style={wideRowStyles.row}>
        <View style={wideRowStyles.fill}>
          <PlayShufflePills {...play} />
        </View>
        {children}
      </View>
    );
  }

  if (children == null || children === false) {
    return (
      <View style={[styles.row, styles.fullWidth]}>
        <PlayShufflePills {...play} />
      </View>
    );
  }

  return (
    <View style={[styles.row, styles.circles]}>
      <IconButton
        icon="shuffle"
        variant="tinted"
        size={PLAY_ROW_HEIGHT}
        accessibilityLabel={`Shuffle ${title}`}
        onPress={onShuffle}
        disabled={disabled}
      />
      <Button
        icon="play"
        title="Play"
        accessibilityLabel={`Play ${title}`}
        onPress={onPlay}
        disabled={disabled}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={styles.playButton}
      />
      {children}
    </View>
  );
}

/**
 * Play and Shuffle as two equal pills, filling the width they're given. Pages
 * and the long-press sheets share them, so they always match.
 */
export function PlayShufflePills({
  title,
  disabled,
  onPlay,
  onShuffle,
}: PlayProps) {
  return (
    <View style={styles.pills}>
      <Button
        icon="play"
        title="Play"
        accessibilityLabel={`Play ${title}`}
        disabled={disabled}
        onPress={onPlay}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={styles.pill}
      />
      <Button
        icon="shuffle"
        title="Shuffle"
        variant="secondary"
        accessibilityLabel={`Shuffle ${title}`}
        disabled={disabled}
        onPress={onShuffle}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={styles.pill}
      />
    </View>
  );
}

/** Shared with the row's skeleton and with a button in the row's place. */
export const wideRowStyles = StyleSheet.create({
  row: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 20,
    // A Pro Max iPhone's width. An iPad would stretch the pills across it.
    maxWidth: 440,
  },
  fill: {
    flex: 1,
  },
});

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  // The pills share the row's width, so a parent that centers its children
  // must not shrink it.
  fullWidth: {
    alignSelf: "stretch",
  },
  circles: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  playButton: {
    width: PLAY_ROW_HEIGHT * 3,
  },
  pills: {
    flexDirection: "row",
    gap: 12,
  },
  pill: {
    paddingHorizontal: 8,
  },
});
