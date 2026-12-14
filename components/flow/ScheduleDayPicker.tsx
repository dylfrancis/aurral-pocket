import { Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

const DAYS = [
  { value: 0, short: "Su", name: "Sunday" },
  { value: 1, short: "M", name: "Monday" },
  { value: 2, short: "T", name: "Tuesday" },
  { value: 3, short: "W", name: "Wednesday" },
  { value: 4, short: "Th", name: "Thursday" },
  { value: 5, short: "F", name: "Friday" },
  { value: 6, short: "S", name: "Saturday" },
];

type Props = {
  value: number[];
  onChange: (next: number[]) => void;
};

/** The last day left on can't be turned off: a flow needs one. */
export function ScheduleDayPicker({ value, onChange }: Props) {
  const colors = useColors();
  const selected = new Set(value);

  const toggle = (day: number) => {
    void Haptics.selectionAsync();
    const next = new Set(selected);
    if (next.has(day)) next.delete(day);
    else next.add(day);
    onChange([...next].sort((a, b) => a - b));
  };

  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Refresh days"
      style={[styles.track, { backgroundColor: colors.inputBackground }]}
    >
      {DAYS.map((day) => {
        const active = selected.has(day.value);
        const isLastDay = active && selected.size === 1;
        return (
          <Pressable
            key={day.value}
            onPress={() => toggle(day.value)}
            disabled={isLastDay}
            accessibilityRole="button"
            accessibilityLabel={day.name}
            accessibilityState={{ selected: active, disabled: isLastDay }}
            style={({ pressed }) => [
              styles.day,
              active && { backgroundColor: colors.brand },
              pressed && !isLastDay && styles.pressed,
            ]}
          >
            <Text
              variant="caption"
              style={[
                styles.label,
                { color: active ? colors.buttonPrimaryText : colors.subtle },
              ]}
            >
              {day.short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  day: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    ...Fonts.semiBold,
  },
});
