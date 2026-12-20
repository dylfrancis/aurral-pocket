import { requireNativeView } from "expo";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { ComponentType } from "react";
import type { ColorValue, NativeSyntheticEvent, ViewProps } from "react-native";

type TextEvent = NativeSyntheticEvent<{ text: string }>;

export type SearchFieldProps = ViewProps & {
  placeholder?: string;
  textColor?: ColorValue;
  /** The cursor and the Cancel button. */
  accentColor?: ColorValue;
  /** Shows Cancel while the field is in use. Defaults to true. */
  showsCancelButton?: boolean;
  onChangeText?: (event: TextEvent) => void;
  onSearchButtonPress?: (event: TextEvent) => void;
};

/**
 * UIKit's search bar inside a page or sheet: it sets its own height, and
 * Cancel clears it. Null on Android, and in a build from before the module.
 */
export const SearchFieldView: ComponentType<SearchFieldProps> | null =
  requireOptionalNativeModule("SearchField")
    ? requireNativeView("SearchField")
    : null;
