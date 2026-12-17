import { FieldGroup, Icon } from "@expo/ui";
import * as Haptics from "expo-haptics";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { useSettingsRow } from "@/components/settings/SettingsRows";
import { ThemeSwatch } from "@/components/settings/Swatch";
import { nativeIcon } from "@/constants/icons";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import { themePalette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import { selectedTheme, useThemeSettings } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";
import type { Theme } from "@/lib/types/theme";

const CHECK = nativeIcon("check");

export function ThemeScreen() {
  const colors = useColors();
  const scheme = useColorScheme();
  const row = useSettingsRow();
  const settings = useThemeSettings();
  const selected = selectedTheme(settings);
  const custom = settings.document.themes;

  const themeRow = (theme: Theme) =>
    row({
      key: theme.id,
      label: theme.name,
      leading: <ThemeSwatch palette={themePalette(theme, scheme)} />,
      trailing:
        theme.id === selected.id ? (
          <Icon name={CHECK} size={16} color={colors.brand} />
        ) : null,
      onPress: () => {
        if (theme.id === selected.id) return;
        Haptics.selectionAsync();
        chooseTheme({ themeId: theme.id });
      },
    });

  return (
    <SettingsForm>
      <FieldGroup.Section>{BUILT_IN_THEMES.map(themeRow)}</FieldGroup.Section>
      {custom.length > 0 ? (
        <FieldGroup.Section title="Your Themes">
          {custom.map(themeRow)}
        </FieldGroup.Section>
      ) : null}
    </SettingsForm>
  );
}
