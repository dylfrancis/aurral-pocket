import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { AppSheet, type Sheet } from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

export const HEADER_ART_SIZE = 56;

/** A sheet of actions: a header, then the actions in a column. */
export function ActionsSheet({
  sheet,
  children,
}: {
  sheet: Sheet;
  children: ReactNode;
}) {
  return (
    <AppSheet sheet={sheet}>
      <View style={styles.body}>{children}</View>
    </AppSheet>
  );
}

/** The top of an actions sheet: its art, its name, and a line under. */
export function ActionsSheetHeader({
  art,
  title,
  subtitle,
}: {
  art: ReactNode;
  title: string;
  subtitle?: string | null;
}) {
  return (
    <View style={styles.header}>
      {art}
      <View style={styles.headerText}>
        <Text variant="body" numberOfLines={2} style={styles.title}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** In place of the actions, while the sheet finds out which it can offer. */
export function SheetLoading() {
  return <ActivityIndicator style={styles.loading} />;
}

/** In place of the actions, to say why there are none. */
export function SheetNote({ children }: { children: string }) {
  return (
    <Text variant="caption" style={styles.note}>
      {children}
    </Text>
  );
}

/** Play and Shuffle side by side, as the sheet's first actions. */
export function PlayShuffleButtons({
  title,
  onPlay,
  onShuffle,
}: {
  title: string;
  onPlay: () => void;
  onShuffle: () => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.buttons}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${title}`}
        onPress={onPlay}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.brand, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <AppIcon name="play" size={18} color={colors.buttonPrimaryText} />
        <Text
          variant="body"
          style={[styles.buttonLabel, { color: colors.buttonPrimaryText }]}
        >
          Play
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Shuffle ${title}`}
        onPress={onShuffle}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.separator, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <AppIcon name="shuffle" size={18} color={colors.text} />
        <Text variant="body" style={styles.buttonLabel}>
          Shuffle
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 4,
  },
  loading: {
    paddingVertical: 16,
  },
  note: {
    paddingVertical: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 12,
  },
  headerText: {
    flex: 1,
    // A sheet measures its rows before it has a width, and with flex alone
    // the text keeps that first, full width and runs past the row's end.
    flexShrink: 1,
    gap: 2,
  },
  title: {
    fontSize: 17,
    lineHeight: 22,
    ...Fonts.semiBold,
  },
  buttons: {
    flexDirection: "row",
    gap: 12,
    paddingBottom: 8,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    borderRadius: 22,
    borderCurve: "continuous",
  },
  buttonLabel: {
    ...Fonts.semiBold,
  },
});
