import { FieldGroup, Host } from "@expo/ui";
import Constants from "expo-constants";
import { Linking, Share } from "react-native";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { useServerHealth } from "@/hooks/auth/use-server-health";
import { nativeIcon } from "@/constants/icons";
import { readPlayerLog } from "@/lib/player/player-log";

const REPO_URL = "https://github.com/dylfrancis/aurral-pocket";
const NEW_ISSUE_URL = "https://github.com/dylfrancis/aurral-pocket/issues/new";

const ICONS = {
  github: nativeIcon("sourceCode"),
  bug: nativeIcon("bug"),
  share: nativeIcon("share"),
};

function openUrl(url: string) {
  Linking.openURL(url).catch(() => {});
}

async function sharePlayerLog(version: string): Promise<void> {
  const log = await readPlayerLog();
  await Share.share({
    message: `Aurral Pocket ${version}\n${log || "Nothing noted yet."}`,
  });
}

export function AboutScreen() {
  const row = useSettingsRow();
  const version =
    (Constants.expoConfig?.extra?.fullVersion as string | undefined) ??
    Constants.expoConfig?.version ??
    "unknown";
  // Injected from .aurral-version by app.config.js, the same pin the API
  // contract workflow boots, so it can't drift from what CI verifies.
  const testedVersion = Constants.expoConfig?.extra?.aurralVersion as
    string | undefined;

  const { data: health } = useServerHealth();
  const serverVersion = health?.appVersion;
  const drifted =
    !!serverVersion && !!testedVersion && serverVersion !== testedVersion;

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section>
          {row({ label: "Version", value: `Aurral Pocket ${version}` })}
          {serverVersion
            ? row({ label: "Server version", value: `Aurral ${serverVersion}` })
            : null}
          {testedVersion
            ? row({ label: "Tested against", value: `Aurral ${testedVersion}` })
            : null}
          {testedVersion ? (
            <FieldGroup.SectionFooter>
              <SettingsNote tone={drifted ? "warning" : undefined}>
                {drifted
                  ? `Your server runs Aurral ${serverVersion}, but this app is verified against ${testedVersion}. Endpoints it calls may have moved, changed, or not exist yet. Some features can break.`
                  : `Every endpoint this app calls is verified against Aurral ${testedVersion}. Other server versions may be missing those endpoints, or may have changed them causing features to potentially break.`}
              </SettingsNote>
            </FieldGroup.SectionFooter>
          ) : null}
        </FieldGroup.Section>
        <FieldGroup.Section>
          {row({
            icon: ICONS.github,
            label: "View on GitHub",
            onPress: () => openUrl(REPO_URL),
          })}
          {row({
            icon: ICONS.bug,
            label: "Report a bug",
            onPress: () => openUrl(NEW_ISSUE_URL),
          })}
          {row({
            icon: ICONS.share,
            label: "Share Player Log",
            onPress: () => {
              sharePlayerLog(version).catch(() => {});
            },
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              The player log lists what playback did about failed or dropped
              streams. Add it to a bug report about playback. It holds no
              addresses, passwords or song names.
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
