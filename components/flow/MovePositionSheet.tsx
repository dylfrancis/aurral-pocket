import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { Button } from "@/components/ui/Button";
import { inputBaseStyle, inputThemedStyle } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";

type Props = {
  songName: string;
  /** Where the song is now, from 1. */
  position: number;
  count: number;
  /** With the new position, from 1, once the sheet has gone. */
  onMove: (position: number) => void;
  onDismiss: () => void;
};

/** Asks where a song goes, by its number in the list. Mounts only while open. */
export function MovePositionSheet({
  songName,
  position,
  count,
  onMove,
  onDismiss,
}: Props) {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const [text, setText] = useState("");
  const target = Number(text);
  const valid =
    /^\d+$/.test(text) && target >= 1 && target <= count && target !== position;

  const handleMove = () => {
    if (!valid) return;
    sheet.close(() => onMove(target));
  };

  return (
    <AppSheet sheet={sheet} background="card">
      <View style={styles.content}>
        <Text variant="title" style={styles.title}>
          Move to Position
        </Text>
        <Text
          variant="caption"
          numberOfLines={1}
          style={[styles.subtitle, { color: colors.subtle }]}
        >
          {`"${songName}" is number ${position} of ${count}`}
        </Text>
        <TextInput
          style={[inputBaseStyle, inputThemedStyle(colorScheme), styles.input]}
          placeholder={`1–${count}`}
          placeholderTextColor={colors.placeholder}
          value={text}
          onChangeText={(next) => setText(next.trim())}
          autoFocus
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={handleMove}
          accessibilityLabel="New position"
        />
        <Button title="Move" onPress={handleMove} disabled={!valid} />
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
  },
  title: {
    fontSize: 20,
    marginBottom: 4,
    ...Fonts.semiBold,
  },
  subtitle: {
    marginBottom: 16,
  },
  input: {
    marginBottom: 12,
  },
});
