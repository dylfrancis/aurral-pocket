import { useEffect } from "react";
import { FieldGroup, Icon } from "@expo/ui";
import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  accentLabel,
  APPEARANCE_LABELS,
  APPEARANCE_OPTIONS,
} from "@/components/settings/appearance";
import { SettingsForm } from "@/components/settings/SettingsForm";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { nativeIcon } from "@/constants/icons";
import { useHasUserAccount } from "@/hooks/share/use-share-links";
import { useColors } from "@/hooks/use-colors";
import { notifyError } from "@/lib/feedback";
import { selectedTheme, useThemeSettings } from "@/lib/theme/store";
import {
  chooseTheme,
  startThemeSync,
  stopThemeSync,
  syncTheme,
} from "@/lib/theme/sync";

const CHECK = nativeIcon("check");

const IMMERSIVE_NOTE = "Colors the app from the playing song’s artwork.";
const SYNC_NOTE =
  "Uses the color scheme, theme and Immersive Mode saved to your Aurral account, and saves your changes to it. The accent stays on this phone.";

export function AppearanceScreen() {
  const colors = useColors();
  const row = useSettingsRow();
  const router = useRouter();
  const settings = useThemeSettings();
  const { appearance, matchArtwork } = settings.document;
  // Aurral keeps a theme only for a user account.
  const hasAccount = useHasUserAccount();
  const startSync = useMutation({
    mutationFn: startThemeSync,
    // Android shows only the title.
    onError: (error) => notifyError("Couldn't sync your theme", error),
  });

  // A theme made on the web a moment ago is here by the time the list opens.
  useEffect(() => {
    void syncTheme();
  }, []);

  return (
    <SettingsForm>
      <FieldGroup.Section title="Color Scheme">
        {APPEARANCE_OPTIONS.map((option) =>
          row({
            key: option,
            label: APPEARANCE_LABELS[option],
            trailing:
              appearance === option ? (
                <Icon name={CHECK} size={16} color={colors.brand} />
              ) : null,
            onPress: () => {
              if (option === appearance) return;
              Haptics.selectionAsync();
              chooseTheme({ appearance: option });
            },
          }),
        )}
      </FieldGroup.Section>
      <FieldGroup.Section>
        {row({
          label: "Theme",
          value: selectedTheme(settings).name,
          opensPage: true,
          onPress: () => router.push("/settings/appearance/theme"),
        })}
        {row({
          label: "Accent",
          value: accentLabel(settings.accent),
          opensPage: true,
          onPress: () => router.push("/settings/appearance/accent"),
        })}
      </FieldGroup.Section>
      <FieldGroup.Section>
        {row({
          label: "Immersive Mode",
          trailing: (
            <SettingsSwitch
              value={matchArtwork}
              onChange={(on) => chooseTheme({ matchArtwork: on })}
              accessibilityLabel="Immersive Mode"
            />
          ),
        })}
        <FieldGroup.SectionFooter>
          <SettingsNote>{IMMERSIVE_NOTE}</SettingsNote>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
      {hasAccount ? (
        <FieldGroup.Section>
          {row({
            label: "Sync with Aurral",
            trailing: (
              <SettingsSwitch
                value={settings.syncs || startSync.isPending}
                disabled={startSync.isPending}
                onChange={(on) => (on ? startSync.mutate() : stopThemeSync())}
                accessibilityLabel="Sync with Aurral"
              />
            ),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>{SYNC_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      ) : null}
    </SettingsForm>
  );
}
