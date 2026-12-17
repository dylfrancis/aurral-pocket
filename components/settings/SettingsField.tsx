import { TextInput, type TextInputProps } from "@expo/ui";
import { formModifiers } from "@/components/settings/form-modifiers";
import { useColors } from "@/hooks/use-colors";

/** A Settings page's text field, for what has to be typed exactly: a name, a key, a URL. */
export function SettingsField(props: TextInputProps) {
  const colors = useColors();
  return (
    <TextInput
      textStyle={{ color: colors.text }}
      placeholderTextColor={colors.placeholder}
      cursorColor={colors.brand}
      modifiers={formModifiers(colors).row}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
    />
  );
}
