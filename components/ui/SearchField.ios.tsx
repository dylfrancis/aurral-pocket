import { StyleSheet } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { SearchFieldView } from "@/modules/search-field";
import type { SearchFieldProps } from "./search-field-types";

/**
 * UIKit's search bar inside a page or sheet, 16 from the edges and colored as
 * the header search bars.
 */
export function SearchField({
  placeholder,
  onChangeText,
  onSubmit,
  showsCancelButton = true,
}: SearchFieldProps) {
  const colors = useColors();
  if (!SearchFieldView) return null;
  return (
    <SearchFieldView
      placeholder={placeholder}
      textColor={colors.text}
      accentColor={colors.text}
      showsCancelButton={showsCancelButton}
      onChangeText={({ nativeEvent }) => onChangeText(nativeEvent.text)}
      onSearchButtonPress={onSubmit}
      style={styles.field}
    />
  );
}

const styles = StyleSheet.create({
  // The bar insets its field by 8, which puts the field 16 from the edge.
  field: {
    marginHorizontal: 8,
  },
});
