import { useState } from "react";
import { FieldGroup, Icon } from "@expo/ui";
import * as Haptics from "expo-haptics";
import { AccentSheet } from "@/components/settings/AccentSheet";
import { AccentWell } from "@/components/settings/AccentWell";
import {
  ACCENT_COLORS,
  accentLabel,
  CUSTOM_ACCENT_LABEL,
  THEME_ACCENT_LABEL,
} from "@/components/settings/appearance";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { useSettingsRow } from "@/components/settings/SettingsRows";
import { ColorSwatch } from "@/components/settings/Swatch";
import { nativeIcon } from "@/constants/icons";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import type { HexColor } from "@/lib/color";
import { themePalette } from "@/lib/theme/palette";
import { selectedTheme, setAccent, useThemeSettings } from "@/lib/theme/store";

const CHECK = nativeIcon("check");
const CUSTOM = nativeIcon("customColor");

export function AccentScreen() {
  const colors = useColors();
  const scheme = useColorScheme();
  const row = useSettingsRow();
  const settings = useThemeSettings();
  const { accent } = settings;
  const [picking, setPicking] = useState(false);
  // As the theme draws it, which can be lighter or darker than picked.
  const shown = (color: HexColor | null) =>
    themePalette(selectedTheme(settings), scheme, { accent: color }).brand;
  const isCustom = accentLabel(accent) === CUSTOM_ACCENT_LABEL;
  const check = <Icon name={CHECK} size={16} color={colors.brand} />;

  const colorRow = (label: string, color: HexColor | null) =>
    row({
      label,
      leading: <ColorSwatch color={shown(color)} />,
      trailing: accent === color ? check : null,
      onPress: () => {
        if (accent === color) return;
        Haptics.selectionAsync();
        setAccent(color);
      },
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
            ...(isCustom && accent
              ? { leading: <ColorSwatch color={shown(accent)} /> }
              : { icon: CUSTOM }),
            trailing: (
              <>
                {isCustom ? check : null}
                {IS_IOS ? (
                  <AccentWell
                    color={accent ?? shown(null)}
                    onPick={setAccent}
                  />
                ) : null}
              </>
            ),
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
