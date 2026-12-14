import { Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import type { AlbumGroupsView } from "@/lib/album-groups";
import { useColors } from "@/hooks/use-colors";

const TAB_HEIGHT = 32;
const MIN_TAP_SIZE = 44;

/**
 * The album page's choice between a plugin's groups, such as "By work", and
 * the plain list. React Native draws it rather than the SwiftUI pill row: a
 * SwiftUI host that mounts once the groups come in, partway down the album's
 * long page, could keep no height, so the first heading lay over the tabs.
 */
export function AlbumViewTabs({
  groupsLabel,
  selected,
  onSelect,
}: {
  groupsLabel: string;
  selected: AlbumGroupsView;
  onSelect: (view: AlbumGroupsView) => void;
}) {
  const colors = useColors();
  const tabs: { id: AlbumGroupsView; label: string }[] = [
    { id: "groups", label: groupsLabel },
    { id: "tracks", label: "By track" },
  ];

  return (
    <View style={styles.row} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const isSelected = tab.id === selected;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            hitSlop={(MIN_TAP_SIZE - TAB_HEIGHT) / 2}
            onPress={() => {
              if (isSelected) return;
              void Haptics.selectionAsync();
              onSelect(tab.id);
            }}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: isSelected ? colors.brand : colors.surfaceMid,
                opacity: pressed && !isSelected ? 0.6 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: isSelected ? colors.buttonPrimaryText : colors.text },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  tab: {
    minHeight: TAB_HEIGHT,
    paddingHorizontal: 14,
    paddingVertical: 6,
    justifyContent: "center",
    borderRadius: Radius.round,
    borderCurve: "continuous",
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    ...Fonts.semiBold,
  },
});
