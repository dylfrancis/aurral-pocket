import { FieldGroup, Host } from "@expo/ui";
import { Alert } from "react-native";
import {
  bitrateChoices,
  formatAt,
  formatValue,
  SAVE_FORMAT_CHOICES,
  TRANSCODE_FORMAT_CHOICES,
} from "@/components/settings/playback";
import { SettingsPicker } from "@/components/settings/SettingsPicker";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { IS_IOS } from "@/constants/platform";
import {
  countSavedAtOtherQuality,
  saveAgainAtCurrentQuality,
} from "@/lib/offline/saved-library";
import {
  getPlaybackSettings,
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  saveQualityKey,
  transcodeKbps,
  type TranscodeProfile,
} from "@/lib/player/transcoding";

/** The streaming profiles, by network, and the one offline saves keep. */
export type TranscodingProfileName = "cellular" | "wifi" | "offline";

/** The Wi-Fi networks that the phone itself marks as costly. */
const CELLULAR_NETWORKS = IS_IOS
  ? "Personal Hotspots and Wi-Fi networks in Low Data Mode count as cellular."
  : "Wi-Fi networks marked as metered count as cellular.";

const STREAMING_NOTE =
  "Changes apply from the next track. If Aurral can’t convert a track, Pocket tries again, then skips it.";

export function TranscodingProfileScreen({
  profileName,
}: {
  profileName: TranscodingProfileName;
}) {
  const row = useSettingsRow();
  const transcoding = usePlaybackSettings().transcoding;
  const profile = transcoding[profileName];
  const offline = profileName === "offline";
  const update = (change: Partial<TranscodeProfile>) => {
    const { transcoding: current } = getPlaybackSettings();
    const next = { ...current[profileName], ...change };
    setPlaybackSettings({ transcoding: { ...current, [profileName]: next } });
    if (offline && saveQualityKey(current.offline) !== saveQualityKey(next)) {
      askToSaveAgain();
    }
  };

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section>
          {row({
            label: "Transcode Format",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Transcode Format"
                options={
                  offline ? SAVE_FORMAT_CHOICES : TRANSCODE_FORMAT_CHOICES
                }
                value={formatValue(profile.format)}
                onChange={(value) => update({ format: formatAt(value) })}
              />
            ),
          })}
          {row({
            label: "Bitrate",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Bitrate"
                options={bitrateChoices(profile.format)}
                value={transcodeKbps(profile.format, profile.kbps)}
                onChange={(kbps) => update({ kbps })}
              />
            ),
          })}
          {row({
            label: "Only Transcode Lossless Files",
            trailing: (
              <SettingsSwitch
                value={profile.losslessOnly}
                onChange={(losslessOnly) => update({ losslessOnly })}
              />
            ),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              {offline
                ? "Songs you save from now on are kept at this quality. Songs already on your phone stay as they are unless you save them again. If Aurral can’t convert a song, it isn’t saved."
                : profileName === "cellular"
                  ? `${CELLULAR_NETWORKS} ${STREAMING_NOTE}`
                  : STREAMING_NOTE}
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        {offline ? (
          <FieldGroup.Section key="saved-copies">
            {row({
              label: "Always Play Saved Copies",
              trailing: (
                <SettingsSwitch
                  value={transcoding.playSavedCopies}
                  onChange={(playSavedCopies) =>
                    setPlaybackSettings({
                      transcoding: {
                        ...getPlaybackSettings().transcoding,
                        playSavedCopies,
                      },
                    })
                  }
                />
              ),
            })}
            <FieldGroup.SectionFooter>
              <SettingsNote>
                A saved song plays from your phone, even online. With this off,
                a song saved at a lower quality streams when your Cellular or
                Wi-Fi setting asks for more.
              </SettingsNote>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}
      </FieldGroup>
    </Host>
  );
}

/** Offers to save the songs on the phone again at the new quality. */
function askToSaveAgain(): void {
  void countSavedAtOtherQuality().then((count) => {
    if (count === 0) return;
    Alert.alert(
      count === 1 ? "Save 1 Song Again?" : `Save ${count} Songs Again?`,
      count === 1
        ? "A song on your phone was saved at another quality. Save it again at this one? It plays from its current copy until the new one is saved."
        : "These songs on your phone were saved at another quality. Save them again at this one? Each plays from its current copy until its new one is saved.",
      [
        { text: "Only New Saves", style: "cancel" },
        {
          text: "Save Again",
          onPress: () => void saveAgainAtCurrentQuality(),
        },
      ],
    );
  });
}
