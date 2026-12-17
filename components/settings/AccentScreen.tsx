import { useState } from "react";
import { FieldGroup } from "@expo/ui";
import { AccentSheet } from "@/components/settings/AccentSheet";
import { AccentWell } from "@/components/settings/AccentWell";
import {
  ACCENT_COLORS,
  accentLabel,
  CUSTOM_ACCENT_LABEL,
  THEME_ACCENT_LABEL,
} from "@/components/settings/appearance";
import { SettingsForm } from "@/components/settings/SettingsForm";
import {
  useChoiceRow,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { ColorSwatch } from "@/components/settings/Swatch";
import { nativeIcon } from "@/constants/icons";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { useAccentPreview } from "@/hooks/use-accent-preview";
import type { HexColor } from "@/lib/color";
import { setAccent, useThemeSettings } from "@/lib/theme/store";

const CUSTOM = nativeIcon("customColor");

export function AccentScreen() {
  const row = useSettingsRow();
  const choice = useChoiceRow();
  const shown = useAccentPreview();
  const { accent } = useThemeSettings();
  const [picking, setPicking] = useState(false);
  const custom = accentLabel(accent) === CUSTOM_ACCENT_LABEL ? accent : null;

  const colorRow = (label: string, color: HexColor | null) =>
    choice({
      label,
      leading: <ColorSwatch color={shown(color)} />,
      selected: accent === color,
      onPick: () => setAccent(color),
    });

  return (
    <>
      <SettingsForm>
        <FieldGroup.Section>
          {colorRow(THEME_ACCENT_LABEL, null)}
        </FieldGroup.Section>
        <FieldGroup.Section>
          {ACCENT_COLORS.map(({ label, color }) => colorRow(label, color))}
        </FieldGroup.Section>
        <FieldGroup.Section>
          {row({
            label: CUSTOM_ACCENT_LABEL,
            ...(custom
              ? { leading: <ColorSwatch color={shown(custom)} /> }
              : { icon: CUSTOM }),
            selected: custom !== null,
            trailing: IS_IOS ? (
              <AccentWell color={accent ?? shown(null)} onPick={setAccent} />
            ) : null,
            opensPage: IS_ANDROID,
            onPress: IS_ANDROID ? () => setPicking(true) : undefined,
          })}
        </FieldGroup.Section>
      </SettingsForm>
      {picking ? (
        <AccentSheet
          color={accent ?? shown(null)}
          onPick={setAccent}
          onDismiss={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
