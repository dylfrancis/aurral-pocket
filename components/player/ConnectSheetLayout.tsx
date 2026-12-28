import { useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { AppSheetScrollView } from "@/components/ui/AppSheet";
import { NativeSlider } from "@/components/ui/NativeSlider";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import type { PlayerTrack } from "@/lib/player/track-item";

/*
 * The Connect sheet's frame, shared by the phone's own outputs and by the
 * view of another Aurral player the phone controls, so the two look alike.
 */

export function ConnectSheetLayout({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <View style={[styles.content, { maxHeight: height * 0.88 }]}>
      <Text style={styles.title} accessibilityRole="header">
        Connect
      </Text>
      {children}
    </View>
  );
}

/**
 * Where the music plays now: its name and what it plays, under an icon, with
 * room for a volume below.
 */
export function ConnectCard({
  name,
  caption,
  track,
  icon,
  menu,
  children,
}: {
  name: string;
  caption?: string | null;
  track: PlayerTrack | null;
  icon: IconKey;
  menu?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.tagFill }]}>
      <View style={styles.current}>
        <View style={styles.currentText}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {caption ? <Text variant="caption">{caption}</Text> : null}
          {track && (
            <Text
              variant="caption"
              numberOfLines={1}
              style={{ color: colors.brand }}
            >
              {track.title} – {track.artist}
            </Text>
          )}
        </View>
        <AppIcon name={icon} size={40} color={colors.brand} />
        {menu}
      </View>
      {children}
    </View>
  );
}

/** The places the music can go, which scroll once there are many. */
export function ConnectDeviceList({ children }: { children: ReactNode }) {
  return (
    <AppSheetScrollView style={styles.devices}>{children}</AppSheetScrollView>
  );
}

/**
 * A device's volume, from 0 to 1. It stays where the finger left it until the
 * device reports a new one, or `onCommit` fails. `onChange` hears it while it
 * drags, for a device that takes changes as they come.
 */
export function VolumeSlider({
  volume,
  onChange,
  onCommit,
}: {
  volume: number;
  onChange?: (volume: number) => void;
  onCommit: (volume: number) => Promise<unknown> | void;
}) {
  const colors = useColors();
  const [dragged, setDragged] = useState<number | null>(null);
  const [reported, setReported] = useState(volume);
  if (volume !== reported) {
    setReported(volume);
    setDragged(null);
  }
  return (
    <NativeSlider
      min={0}
      max={1}
      value={dragged ?? volume}
      onValueChange={(value) => {
        setDragged(value);
        onChange?.(value);
      }}
      onSlidingComplete={(value) => {
        onCommit(value)?.catch(() => setDragged(null));
      }}
      filledTrackColor={colors.brand}
      unfilledTrackColor={colors.tagFillPressed}
      thumbColor={colors.text}
      accessibilityLabel="Volume"
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 16,
  },
  title: {
    ...Fonts.bold,
    fontSize: 20,
    lineHeight: 26,
  },
  card: {
    borderRadius: Radius.surface,
    padding: 16,
    gap: 12,
  },
  current: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  currentText: {
    flex: 1,
    // A sheet measures its rows before it has a width, and with flex alone
    // the text keeps that first, full width and runs past the row's end.
    flexShrink: 1,
    gap: 4,
  },
  name: {
    ...Fonts.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  // The card and the button around the list take the rest of the sheet.
  devices: {
    flexShrink: 1,
    maxHeight: 320,
  },
});
