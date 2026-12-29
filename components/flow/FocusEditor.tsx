import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/Text";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

type Props = {
  /** Read aloud, and shown above the field unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  placeholder: string;
  value: string[];
  onChange: (next: string[]) => void;
};

export function FocusEditor({
  label,
  hideLabel = false,
  placeholder,
  value,
  onChange,
}: Props) {
  const colors = useColors();
  const [draft, setDraft] = useState("");

  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (value.includes(trimmed)) {
      setDraft("");
      return;
    }
    Haptics.selectionAsync();
    onChange([...value, trimmed]);
    setDraft("");
  };

  const remove = (entry: string) => {
    Haptics.selectionAsync();
    onChange(value.filter((item) => item !== entry));
  };

  return (
    <View style={styles.wrap}>
      {hideLabel ? null : (
        <Text variant="body" style={{ ...Fonts.medium }}>
          {label}
        </Text>
      )}
      <View style={styles.inputRow}>
        <Input
          style={styles.input}
          placeholder={placeholder}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          accessibilityLabel={label}
          returnKeyType="done"
        />
        <Pressable
          onPress={submit}
          disabled={!draft.trim()}
          style={({ pressed }) => [
            styles.addButton,
            {
              backgroundColor: colors.brand,
              opacity: pressed || !draft.trim() ? 0.4 : 1,
            },
          ]}
          accessibilityLabel={`Add ${label}`}
        >
          <AppIcon name="add" size={20} color={colors.buttonPrimaryText} />
        </Pressable>
      </View>
      {value.length === 0 ? null : (
        <View style={styles.entries}>
          {value.map((entry) => (
            <Chip
              key={entry}
              label={entry}
              variant="brand"
              size="md"
              onRemove={() => remove(entry)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
  },
  input: {
    flex: 1,
  },
  addButton: {
    width: 50,
    height: 50,
    borderRadius: Radius.round,
    alignItems: "center",
    justifyContent: "center",
  },
  entries: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
