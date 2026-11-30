import { StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";
import { Host } from "@expo/ui";
import { FilterChip, Icon, Row, Text } from "@expo/ui/jetpack-compose";
import {
  height,
  horizontalScroll,
  padding,
} from "@expo/ui/jetpack-compose/modifiers";
import { drawable } from "@/constants/icons";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { isPillSelected, type PillRowProps } from "./pill-row";

export function PillRow<Id extends string>({
  items,
  selected,
  onSelect,
  size = "regular",
}: PillRowProps<Id>) {
  const scheme = useColorScheme();
  const colors = Colors[scheme];

  return (
    <Host
      matchContents={{ vertical: true }}
      colorScheme={scheme}
      style={styles.host}
    >
      <Row
        horizontalArrangement={{ spacedBy: 8 }}
        modifiers={[horizontalScroll(), padding(16, 4, 16, 4)]}
      >
        {items.map((item) => {
          const isSelected = isPillSelected(selected, item.id);
          const foreground = isSelected
            ? colors.buttonPrimaryText
            : colors.text;
          return (
            <FilterChip
              // Keyed by the count too: the label's nested Text doesn't redraw
              // when only the count changes, so the chip remounts instead.
              key={`${item.id}:${item.count ?? ""}`}
              selected={isSelected}
              onClick={() => {
                if (isSelected && typeof selected === "string") return;
                void Haptics.selectionAsync();
                onSelect(item.id);
              }}
              colors={{
                labelColor: colors.text,
                iconColor: colors.text,
                selectedContainerColor: colors.brand,
                selectedLabelColor: colors.buttonPrimaryText,
                selectedLeadingIconColor: colors.buttonPrimaryText,
              }}
              border={{ color: colors.separator }}
              // Material's chip is 32dp tall with a labelLarge label.
              modifiers={size === "small" ? SMALL_CHIP : undefined}
            >
              {item.icon !== undefined ? (
                <FilterChip.LeadingIcon>
                  <Icon
                    source={drawable(item.icon)}
                    size={18}
                    tint={foreground}
                  />
                </FilterChip.LeadingIcon>
              ) : null}
              <FilterChip.Label>
                <Text
                  color={foreground}
                  style={size === "small" ? SMALL_LABEL : undefined}
                >
                  {item.label}
                  {item.count !== undefined ? (
                    <Text color={isSelected ? foreground : colors.subtle}>
                      {` ${item.count}`}
                    </Text>
                  ) : null}
                </Text>
              </FilterChip.Label>
            </FilterChip>
          );
        })}
      </Row>
    </Host>
  );
}

const SMALL_CHIP = [height(28)];
const SMALL_LABEL = { typography: "labelMedium" } as const;

const styles = StyleSheet.create({
  host: {
    alignSelf: "stretch",
  },
});
