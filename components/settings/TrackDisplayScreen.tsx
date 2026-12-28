import { StyleSheet, View } from "react-native";
import ReorderableList, { reorderItems } from "react-native-reorderable-list";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LayoutRow } from "@/components/settings/SectionLayoutEditor";
import { Switch } from "@/components/ui/Switch";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import {
  setPlaybackSettings,
  TRACK_FIELDS,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";

export function TrackDisplayScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { nowPlayingLayout, showQualityBadges } = usePlaybackSettings();

  function toggleField(id: string) {
    setPlaybackSettings({
      nowPlayingLayout: nowPlayingLayout.map((field) =>
        field.id === id ? { ...field, enabled: !field.enabled } : field,
      ),
    });
  }

  return (
    <ReorderableList
      data={nowPlayingLayout}
      keyExtractor={(field) => field.id}
      onReorder={({ from, to }) =>
        setPlaybackSettings({
          nowPlayingLayout: reorderItems(nowPlayingLayout, from, to),
        })
      }
      contentInsetAdjustmentBehavior="never"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingHorizontal: 20,
        paddingBottom: insets.bottom + 24,
      }}
      ListHeaderComponent={
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            Track Lists
          </Text>
          <View style={styles.row}>
            <Text style={styles.label}>Show Quality Badges</Text>
            <Switch
              accessibilityLabel="Show Quality Badges"
              value={showQualityBadges}
              onValueChange={(on) =>
                setPlaybackSettings({ showQualityBadges: on })
              }
            />
          </View>
          <Text variant="caption">
            Shows bit depth and sample rate when available, otherwise format or
            bitrate.
          </Text>
          <Text accessibilityRole="header" style={styles.heading}>
            Now Playing
          </Text>
          <Text variant="caption">
            Hold and drag to change the order above the progress bar. Tracks
            without quality data always show bitrate followed by format.
          </Text>
        </>
      }
      renderItem={({ item }) => (
        <LayoutRow
          section={{ ...item, label: TRACK_FIELDS[item.id] }}
          switchDisabled={false}
          onToggle={toggleField}
          textColor={colors.text}
          subtleColor={colors.subtle}
          separatorColor={colors.separator}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  heading: { ...Fonts.semiBold, fontSize: 18, marginTop: 24, marginBottom: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 8,
  },
  label: { flex: 1, fontSize: 16, ...Fonts.medium },
});
