import type { ReactNode } from "react";
import { FieldGroup } from "@expo/ui";
import { formModifiers } from "@/components/settings/form-modifiers";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";

/** A Settings page: a full-screen native form, holding `FieldGroup.Section`s. */
export function SettingsForm({ children }: { children: ReactNode }) {
  const { form } = formModifiers(useColors());
  return (
    <ThemedHost style={{ flex: 1 }}>
      <FieldGroup modifiers={form}>{children}</FieldGroup>
    </ThemedHost>
  );
}
