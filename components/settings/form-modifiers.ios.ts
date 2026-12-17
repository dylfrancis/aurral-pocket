import {
  background,
  listRowBackground,
  scrollContentBackground,
} from "@expo/ui/swift-ui/modifiers";
import type { Palette } from "@/lib/theme/palette";

/** SwiftUI draws a form in the system's grays unless told otherwise. */
export function formModifiers(colors: Palette) {
  return {
    form: [scrollContentBackground("hidden"), background(colors.background)],
    row: [listRowBackground(colors.card)],
  };
}
