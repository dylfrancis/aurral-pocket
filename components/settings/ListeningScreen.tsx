import { FieldGroup, Host } from "@expo/ui";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import {
  LISTENING_SERVICES,
  SERVICE_LABELS,
  serviceSummary,
} from "@/components/settings/listening";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { useListeningHistory } from "@/hooks/me/use-listening-history";
import { useScrobbleStatus } from "@/hooks/me/use-scrobbling";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { useAccounts } from "@/lib/accounts";
import { linkDiscord, unlinkDiscord, useDiscord } from "@/lib/discord";
import {
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import { discordNeedsSignIn, isDiscordAvailable } from "@/modules/discord";

/**
 * Discord's permission screen lists far more than Aurral uses. Android has
 * none: the song goes through the Discord app.
 */
function askToLinkDiscord() {
  if (!discordNeedsSignIn) {
    void linkDiscord();
    return;
  }
  Alert.alert(
    "Connect Discord?",
    "Discord will ask to let Aurral manage your friends list and send invites. It doesn’t offer anything smaller. Aurral only shows what you’re playing.",
    [
      { text: "Cancel", style: "cancel" },
      { text: "Continue", onPress: () => void linkDiscord() },
    ],
  );
}

export function ListeningScreen() {
  const router = useRouter();
  const row = useSettingsRow();
  const history = useListeningHistory();
  const status = useScrobbleStatus();
  const discordSection = useDiscordSection();
  const failed = history.isError || status.isError;

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section title="Services">
          {LISTENING_SERVICES.map((service) =>
            row({
              key: service,
              label: SERVICE_LABELS[service],
              value:
                history.data && status.data
                  ? serviceSummary(history.data[service], status.data[service])
                  : null,
              opensPage: true,
              onPress: () =>
                router.push({
                  pathname: "/settings/listening/[service]",
                  params: { service },
                }),
            }),
          )}
          {failed
            ? row({
                label: "Try Again",
                action: true,
                onPress: () => {
                  if (history.isError) void history.refetch();
                  if (status.isError) void status.refetch();
                },
              })
            : null}
          <FieldGroup.SectionFooter>
            <SettingsNote tone={failed ? "warning" : undefined}>
              {failed
                ? "Couldn’t load your listening services."
                : "Your history shapes recommendations. Scrobbling sends what you play."}
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        {isDiscordAvailable ? discordSection : null}
      </FieldGroup>
    </Host>
  );
}

function discordNote(
  discord: ReturnType<typeof useDiscord>,
  syncs: boolean,
): string {
  if (discord.error) return discord.error;
  const shown = discord.song
    ? `Showing “${discord.song}” on your Discord profile.`
    : discordNeedsSignIn
      ? "Shows the song you’re playing on your Discord profile."
      : "Shows the song you’re playing on your Discord profile, through the Discord app.";
  return syncs && discord.linked
    ? `${shown} Every account uses this Discord while Sync Settings is on.`
    : shown;
}

/**
 * Returns the section element itself: Android wraps any FieldGroup child that
 * isn't a Section in a section of its own.
 */
function useDiscordSection() {
  const row = useSettingsRow();
  const discord = useDiscord();
  const { syncsSettings } = useAccounts();
  const { discordTrackLinks } = usePlaybackSettings();

  return (
    <FieldGroup.Section title="Discord">
      {discord.linked
        ? row({
            label: "Share Track Details",
            subtitle: "Adds a View on Aurral button",
            trailing: (
              <SettingsSwitch
                value={discordTrackLinks}
                onChange={(on) =>
                  setPlaybackSettings({ discordTrackLinks: on })
                }
                accessibilityLabel="Share Track Details"
              />
            ),
          })
        : null}
      {discord.linked
        ? row({
            label: "Disconnect Discord",
            destructive: true,
            onPress: () => void unlinkDiscord(),
          })
        : row({
            label: "Connect Discord",
            action: true,
            onPress: askToLinkDiscord,
          })}
      <FieldGroup.SectionFooter>
        <SettingsNote tone={discord.error ? "warning" : undefined}>
          {discordNote(discord, syncsSettings)}
        </SettingsNote>
      </FieldGroup.SectionFooter>
    </FieldGroup.Section>
  );
}
