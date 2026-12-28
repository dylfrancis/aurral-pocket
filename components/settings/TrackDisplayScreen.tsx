import { FieldGroup } from "@expo/ui";
import { SettingsForm } from "@/components/settings/SettingsForm";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import {
  setPlaybackSettings,
  TRACK_FIELDS,
  TRACK_FIELD_IDS,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";

export function TrackDisplayScreen() {
  const row = useSettingsRow();
  const { nowPlayingFields, showQualityBadges } = usePlaybackSettings();

  return (
    <SettingsForm>
      <FieldGroup.Section title="Track Lists">
        {row({
          label: "Show Quality Badges",
          trailing: (
            <SettingsSwitch
              accessibilityLabel="Show Quality Badges"
              value={showQualityBadges}
              onChange={(on) => setPlaybackSettings({ showQualityBadges: on })}
            />
          ),
        })}
        <FieldGroup.SectionFooter>
          <SettingsNote>
            Shows bit depth and sample rate when available, otherwise format or
            bitrate.
          </SettingsNote>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
      <FieldGroup.Section title="Now Playing">
        {TRACK_FIELD_IDS.map((id) =>
          row({
            key: id,
            label: TRACK_FIELDS[id],
            subtitle:
              id === "quality" ? "Bit depth and sample rate" : undefined,
            trailing: (
              <SettingsSwitch
                accessibilityLabel={TRACK_FIELDS[id]}
                value={nowPlayingFields.includes(id)}
                onChange={(on) =>
                  setPlaybackSettings({
                    nowPlayingFields: TRACK_FIELD_IDS.filter((field) =>
                      field === id ? on : nowPlayingFields.includes(field),
                    ),
                  })
                }
              />
            ),
          }),
        )}
        <FieldGroup.SectionFooter>
          <SettingsNote>
            Choose what appears above the progress bar. Missing details are
            skipped. Long selections may be shortened.
          </SettingsNote>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
    </SettingsForm>
  );
}
