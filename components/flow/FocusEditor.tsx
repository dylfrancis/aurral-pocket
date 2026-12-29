import { useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/Text";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Fonts } from "@/constants/theme";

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
        <IconButton
          icon="add"
          variant="filled"
          size={50}
          accessibilityLabel={`Add ${label}`}
          disabled={!draft.trim()}
          onPress={submit}
        />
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
  entries: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
