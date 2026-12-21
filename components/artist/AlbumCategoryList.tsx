import { FlatList, StyleSheet, View } from "react-native";
import { Card } from "@/components/ui/Card";
import { AppIcon } from "@/components/ui/AppIcon";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import type { ReleaseSection } from "@/lib/release-groups";
import { useColors } from "@/hooks/use-colors";

const MAX_VISIBLE = 10;

type AlbumCategoryListProps<T> = {
  section: ReleaseSection;
  label: string;
  items: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => React.ReactElement;
  /** Opens the whole list. Without it, the row holds every item. */
  onNavigate?: (section: ReleaseSection, label: string) => void;
};

export function AlbumCategoryList<T>({
  section,
  label,
  items,
  keyExtractor,
  renderItem,
  onNavigate,
}: AlbumCategoryListProps<T>) {
  const colors = useColors();

  if (items.length === 0) return null;

  const visible = onNavigate ? items.slice(0, MAX_VISIBLE) : items;
  const hasMore = items.length > MAX_VISIBLE;

  const handleNavigate = onNavigate
    ? () => onNavigate(section, label)
    : undefined;

  return (
    <View style={styles.container}>
      <SectionHeader
        title={label}
        count={items.length}
        onNavigate={handleNavigate}
      />
      <FlatList
        horizontal
        data={visible}
        keyExtractor={keyExtractor}
        renderItem={({ item }) => renderItem(item)}
        ListFooterComponent={
          hasMore && onNavigate
            ? () => (
                <Card
                  onPress={() => onNavigate(section, label)}
                  radius={10}
                  pressedOpacity={0.7}
                  style={styles.viewAllCard}
                >
                  <AppIcon name="viewGrid" size={24} color={colors.brand} />
                  <Text variant="caption" style={{ color: colors.brand }}>
                    View All
                  </Text>
                </Card>
              )
            : undefined
        }
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  list: {
    paddingHorizontal: 16,
  },
  viewAllCard: {
    width: 150,
    height: 150,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginRight: 12,
  },
});
