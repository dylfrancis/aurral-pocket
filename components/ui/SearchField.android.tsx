import { DockedSearchBar, Icon, Text } from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
import { StyleSheet } from "react-native";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { drawable } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import type { SearchFieldProps } from "./search-field-types";

/** Material's docked search bar inside a page or sheet, 16 from the edges. */
export function SearchField({ placeholder, onChangeText }: SearchFieldProps) {
  const colors = useColors();
  return (
    <ThemedHost matchContents={{ vertical: true }} style={styles.field}>
      <DockedSearchBar
        onQueryChange={onChangeText}
        modifiers={[fillMaxWidth()]}
      >
        <DockedSearchBar.LeadingIcon>
          <Icon source={drawable("search")} size={24} tint={colors.subtle} />
        </DockedSearchBar.LeadingIcon>
        <DockedSearchBar.Placeholder>
          <Text color={colors.subtle}>{placeholder}</Text>
        </DockedSearchBar.Placeholder>
      </DockedSearchBar>
    </ThemedHost>
  );
}

const styles = StyleSheet.create({
  field: {
    marginHorizontal: 16,
    marginTop: 4,
  },
});
