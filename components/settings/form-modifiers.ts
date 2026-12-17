import type { ModifierConfig } from "@expo/ui/swift-ui/modifiers";
import type { Palette } from "@/lib/theme/palette";

type FormModifiers = { form: ModifierConfig[]; row: ModifierConfig[] };

/** Android draws a form from its host's colors, so it needs none. */
export function formModifiers(_colors: Palette): Partial<FormModifiers> {
  return {};
}
