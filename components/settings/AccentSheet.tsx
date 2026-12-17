import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { Button } from "@/components/ui/Button";
import { inputBaseStyle, inputThemedStyle } from "@/components/ui/Input";
import { NativeSlider } from "@/components/ui/NativeSlider";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import {
  hexToHsv,
  hsvToHex,
  normalizeHex,
  type HexColor,
  type Hsv,
} from "@/lib/color";
import { themePalette } from "@/lib/theme/palette";
import { selectedTheme, useThemeSettings } from "@/lib/theme/store";

const SLIDERS = [
  { key: "h", label: "Hue", max: 360 },
  { key: "s", label: "Saturation", max: 1 },
  { key: "v", label: "Brightness", max: 1 },
] as const satisfies readonly { key: keyof Hsv; label: string; max: number }[];

type Props = {
  color: HexColor;
  /** Once the sheet has gone. */
  onPick: (color: HexColor) => void;
  onDismiss: () => void;
};

/** Picks any accent on Android. Mounts only while open. */
export function AccentSheet({ color, onPick, onDismiss }: Props) {
  const colors = useColors();
  const scheme = useColorScheme();
  const theme = selectedTheme(useThemeSettings());
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [text, setText] = useState<string>(color);
  const picked = normalizeHex(text);
  // As the theme will draw it, which can be lighter or darker than picked.
  const preview = picked && themePalette(theme, scheme, { accent: picked });

  const slide = (key: keyof Hsv, value: number) => {
    const next = { ...hsv, [key]: value };
    setHsv(next);
    setText(hsvToHex(next));
  };

  const type = (value: string) => {
    setText(value);
    const typed = normalizeHex(value);
    if (typed) setHsv(hexToHsv(typed));
  };

  const use = () => {
    if (picked) sheet.close(() => onPick(picked));
  };

  return (
    <AppSheet sheet={sheet} background="card">
      <View style={styles.content}>
        <View style={styles.header}>
          <View
            style={[
              styles.preview,
              { backgroundColor: preview?.brand ?? colors.inputBackground },
            ]}
          />
          <Text variant="title" style={styles.title}>
            Custom Accent
          </Text>
        </View>
        {SLIDERS.map(({ key, label, max }) => (
          <View key={key}>
            <Text variant="caption" style={{ color: colors.subtle }}>
              {label}
            </Text>
            <NativeSlider
              value={hsv[key]}
              min={0}
              max={max}
              filledTrackColor={preview?.brand ?? colors.brand}
              unfilledTrackColor={colors.separator}
              thumbColor={preview?.brand ?? colors.brand}
              accessibilityLabel={label}
              onValueChange={(value) => slide(key, value)}
            />
          </View>
        ))}
        <TextInput
          style={[inputBaseStyle, inputThemedStyle(colors), styles.input]}
          value={text}
          onChangeText={type}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={7}
          placeholder="#3b82f6"
          placeholderTextColor={colors.placeholder}
          returnKeyType="done"
          onSubmitEditing={use}
          accessibilityLabel="Hex code"
        />
        <Button title="Use Color" onPress={use} disabled={!picked} />
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 4,
  },
  preview: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  title: {
    flexShrink: 1,
    fontSize: 20,
    ...Fonts.semiBold,
  },
  input: {
    marginTop: 4,
  },
});
