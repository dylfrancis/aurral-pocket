import {
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  StyleSheet,
} from "react-native";
import { forwardRef } from "react";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import type { Palette } from "@/lib/theme/palette";

export const inputThemedStyle = (
  colors: Pick<Palette, "inputBackground" | "inputText">,
) =>
  ({
    backgroundColor: colors.inputBackground,
    color: colors.inputText,
    ...Fonts.regular,
  }) as const;

export const inputBaseStyle = StyleSheet.create({
  input: {
    width: "100%",
    height: 50,
    borderRadius: Radius.compact,
    paddingHorizontal: 16,
    fontSize: 16,
  },
}).input;

export const Input = forwardRef<TextInputInstance, TextInputProps>(
  function Input({ style, ...rest }, ref) {
    const colors = useColors();

    return (
      <TextInput
        ref={ref}
        style={[inputBaseStyle, inputThemedStyle(colors), style]}
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        {...rest}
      />
    );
  },
);
