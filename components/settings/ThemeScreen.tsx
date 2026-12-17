import { FieldGroup } from "@expo/ui";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { useChoiceRow } from "@/components/settings/SettingsRows";
import { ThemeSwatch } from "@/components/settings/Swatch";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { themePreview } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import { selectedTheme, useThemeSettings } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";
import type { Theme } from "@/lib/types/theme";

export function ThemeScreen() {
  const scheme = useColorScheme();
  const choice = useChoiceRow();
  const settings = useThemeSettings();
  const selected = selectedTheme(settings);
  const custom = settings.document.themes;

  const themeRow = (theme: Theme) =>
    choice({
      key: theme.id,
      label: theme.name,
      leading: <ThemeSwatch {...themePreview(theme, scheme)} />,
      selected: theme.id === selected.id,
      onPick: () => chooseTheme({ themeId: theme.id }),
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
