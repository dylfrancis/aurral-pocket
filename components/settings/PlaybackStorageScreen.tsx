import { FieldGroup, Host } from "@expo/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  CACHE_SIZE_CHOICES,
  CAST_QUALITY_CHOICES,
  castQualityAt,
  castQualityValue,
  FAVORITES_SAVE_CHOICES,
  favoritesSaveAt,
  favoritesSaveValue,
  PREFETCH_CHOICES,
  QUEUE_LIMIT_CHOICES,
  formatAt,
  formatValue,
  profileSummary,
  saveVolumeChoices,
  TRANSCODE_FORMAT_CHOICES,
} from "@/components/settings/playback";
import { SettingsPicker } from "@/components/settings/SettingsPicker";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { useFavoritesSaveChoice } from "@/hooks/offline/use-favorites-save";
import { confirmDestructive } from "@/lib/feedback";
import { clearAudioCache, useCachedBytes } from "@/lib/offline/audio-cache";
import { formatBytes } from "@/lib/offline/format";
import { useHasSavedLyrics, useSavedBytes } from "@/lib/offline/saved-library";
import { useMountedVolumes } from "@/lib/offline/storage-volumes";
import {
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import { CAN_TURN_UP_QUIET_TRACKS } from "@/lib/player/loudness";
import { setCastQuality, setGoogleCast } from "@/lib/player/player";

const CASTING_NOTE =
  "Plays on Cast speakers and TVs on your network. While it’s on, Google may collect usage data. After you turn it off, that stops once you close Aurral.";
const CAST_QUALITY_NOTE =
  "Automatic sends lossless songs as MP3 320 when they’d reach a speaker through aurral.dev, which can make it skip, and the original otherwise.";

const PLAYBACK_NOTE = [
  "Prefetch keeps the next tracks on your phone while one plays, so a drop in signal doesn’t stop the music.",
  "With Wi-Fi Only, prefetch and offline saves wait for Wi-Fi.",
  "When the queue ends, Autoplay keeps playing similar music from your Library.",
  "Level Loud Tracks turns down tracks Aurral measures as loud.",
  CAN_TURN_UP_QUIET_TRACKS
    ? "Turn Up Quiet Tracks raises quiet ones by up to 6 dB, holding back their loudest peaks."
    : "Quiet tracks stay as they are.",
].join(" ");

/** The Storage footer. Save Offline To is explained only where it shows. */
function storageNote(cardOut: boolean, hasVolumeChoice: boolean): string {
  return [
    "Save Favorites keeps your favorite songs, and albums if you choose, on this phone, and saves new favorites as you add them.",
    hasVolumeChoice
      ? cardOut
        ? "The SD card your saves go to isn’t in. Songs saved on it stream until it’s back, and new saves wait for it. Choose Internal Storage to save there instead."
        : "Save Offline To sets where new saves go. Songs already saved stay where they are."
      : null,
    "Clearing the cache keeps the track that’s playing and fetches again from the next one. What you saved offline stays.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function PlaybackStorageScreen() {
  const router = useRouter();
  const row = useSettingsRow();
  const settings = usePlaybackSettings();
  const cachedBytes = useCachedBytes();
  const savedBytes = useSavedBytes();
  const [clearing, setClearing] = useState(false);
  const profiles = settings.transcoding;
  const favoritesSave = useFavoritesSaveChoice();
  // A choice turned down at its question leaves the picker on it, so the
  // picker is drawn again to show the setting.
  const [favoritesPickerKey, setFavoritesPickerKey] = useState(0);
  const hasSavedLyrics = useHasSavedLyrics();
  // A cancelled turn-off redraws the switch, which would otherwise show off.
  const [saveLyricsKey, setSaveLyricsKey] = useState(0);
  const volumes = useMountedVolumes();
  const volumeChoices = saveVolumeChoices(volumes, settings.saveVolume);
  // Only on Android, with a card in or one chosen.
  const hasVolumeChoice = volumeChoices.ids.length > 1;
  const cardOut =
    settings.saveVolume !== null &&
    !volumes.some((volume) => volume.id === settings.saveVolume);

  const clear = () => {
    setClearing(true);
    clearAudioCache().finally(() => setClearing(false));
  };

  const changeSaveLyrics = (saveLyrics: boolean) => {
    if (saveLyrics || !hasSavedLyrics) {
      setPlaybackSettings({ saveLyrics });
      return;
    }
    confirmDestructive({
      title: "Delete Saved Lyrics?",
      message:
        "Lyrics saved with your offline songs will be deleted. They’ll show only with a connection to your server.",
      confirm: "Delete",
      onConfirm: () => setPlaybackSettings({ saveLyrics: false }),
      onCancel: () => setSaveLyricsKey((key) => key + 1),
    });
  };

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section title="Transcoding">
          {row({
            label: "Cellular",
            value: profileSummary(profiles.cellular),
            opensPage: true,
            onPress: () =>
              router.push({
                pathname: "/settings/playback/[network]",
                params: { network: "cellular" },
              }),
          })}
          {row({
            label: "Wi-Fi",
            value: profileSummary(profiles.wifi),
            opensPage: true,
            onPress: () =>
              router.push({
                pathname: "/settings/playback/[network]",
                params: { network: "wifi" },
              }),
          })}
          {row({
            label: "Offline Saves",
            value: profileSummary(profiles.offline, "Original"),
            opensPage: true,
            onPress: () =>
              router.push({
                pathname: "/settings/playback/[network]",
                params: { network: "offline" },
              }),
          })}
          {row({
            label: "Prefer Lossless on Wi-Fi",
            trailing: (
              <SettingsSwitch
                value={profiles.preferLosslessOnWifi}
                onChange={(preferLosslessOnWifi) =>
                  setPlaybackSettings({
                    transcoding: { ...profiles, preferLosslessOnWifi },
                  })
                }
              />
            ),
          })}
          {row({
            label: "Transcoding Fallback",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Transcoding Fallback"
                value={formatValue(profiles.fallbackFormat)}
                options={TRANSCODE_FORMAT_CHOICES}
                onChange={(value) =>
                  setPlaybackSettings({
                    transcoding: {
                      ...profiles,
                      fallbackFormat: formatAt(value),
                    },
                  })
                }
              />
            ),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              Server Default uses Aurral’s usual streams. The fallback format is
              for files Pocket can’t play directly. Transcoding uses your
              existing session on supported Aurral servers. Offline Saves sets
              the quality of the songs you save to your phone.
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section title="Playback">
          {row({
            label: "Prefetch Ahead",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Prefetch Ahead"
                value={settings.prefetchAhead}
                options={PREFETCH_CHOICES}
                onChange={(prefetchAhead) =>
                  setPlaybackSettings({ prefetchAhead })
                }
              />
            ),
          })}
          {row({
            label: "Queue Length",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Queue Length"
                value={settings.queueLimit}
                options={QUEUE_LIMIT_CHOICES}
                onChange={(queueLimit) => setPlaybackSettings({ queueLimit })}
              />
            ),
          })}
          {row({
            label: "Wi-Fi Only",
            trailing: (
              <SettingsSwitch
                value={settings.wifiOnly}
                onChange={(wifiOnly) => setPlaybackSettings({ wifiOnly })}
              />
            ),
          })}
          {row({
            label: "Autoplay",
            trailing: (
              <SettingsSwitch
                value={settings.autoplay}
                onChange={(autoplay) => setPlaybackSettings({ autoplay })}
              />
            ),
          })}
          {row({
            label: "Level Loud Tracks",
            trailing: (
              <SettingsSwitch
                value={settings.levelLoudTracks}
                onChange={(levelLoudTracks) =>
                  setPlaybackSettings({ levelLoudTracks })
                }
              />
            ),
          })}
          {CAN_TURN_UP_QUIET_TRACKS
            ? row({
                label: "Turn Up Quiet Tracks",
                trailing: (
                  <SettingsSwitch
                    value={settings.turnUpQuietTracks}
                    onChange={(turnUpQuietTracks) =>
                      setPlaybackSettings({ turnUpQuietTracks })
                    }
                  />
                ),
              })
            : null}
          <FieldGroup.SectionFooter>
            <SettingsNote>{PLAYBACK_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section title="Casting">
          {row({
            label: "Google Cast",
            trailing: (
              <SettingsSwitch
                value={settings.googleCast}
                onChange={(on) => void setGoogleCast(on).catch(() => {})}
              />
            ),
          })}
          {settings.googleCast
            ? row({
                label: "Cast Quality",
                trailing: (
                  <SettingsPicker
                    accessibilityLabel="Cast Quality"
                    value={castQualityValue(settings.castQuality)}
                    options={CAST_QUALITY_CHOICES}
                    onChange={(value) => setCastQuality(castQualityAt(value))}
                  />
                ),
              })
            : null}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              {settings.googleCast
                ? `${CASTING_NOTE} ${CAST_QUALITY_NOTE}`
                : CASTING_NOTE}
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section title="Lyrics">
          {row({
            label: "Keep Screen On with Lyrics",
            trailing: (
              <SettingsSwitch
                value={settings.keepScreenOnWithLyrics}
                onChange={(keepScreenOnWithLyrics) =>
                  setPlaybackSettings({ keepScreenOnWithLyrics })
                }
              />
            ),
          })}
          {row({
            label: "Save Lyrics Offline",
            trailing: (
              <SettingsSwitch
                key={saveLyricsKey}
                value={settings.saveLyrics}
                onChange={changeSaveLyrics}
              />
            ),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              Your screen stays on while lyrics are open and a song plays. Save
              Lyrics Offline keeps the lyrics of songs you save offline on this
              phone, so they show without a connection.
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section title="Storage">
          {row({
            label: "Cache Size",
            trailing: (
              <SettingsPicker
                accessibilityLabel="Cache Size"
                value={settings.cacheBytes}
                options={CACHE_SIZE_CHOICES}
                onChange={(cacheBytes) => setPlaybackSettings({ cacheBytes })}
              />
            ),
          })}
          {row({ label: "Cache", value: formatBytes(cachedBytes) })}
          {row({ label: "Saved Offline", value: formatBytes(savedBytes) })}
          {hasVolumeChoice
            ? row({
                label: "Save Offline To",
                trailing: (
                  <SettingsPicker
                    accessibilityLabel="Save Offline To"
                    value={volumeChoices.value}
                    options={volumeChoices.options}
                    onChange={(value) =>
                      setPlaybackSettings({
                        saveVolume: volumeChoices.ids[value] ?? null,
                      })
                    }
                  />
                ),
              })
            : null}
          {row({
            label: "Save Favorites",
            trailing: (
              <SettingsPicker
                key={favoritesPickerKey}
                accessibilityLabel="Save Favorites"
                value={favoritesSaveValue(favoritesSave.mode)}
                options={FAVORITES_SAVE_CHOICES}
                onChange={(value) =>
                  favoritesSave.choose(favoritesSaveAt(value), {
                    onCancel: () => setFavoritesPickerKey((key) => key + 1),
                  })
                }
              />
            ),
          })}
          {row({
            key: "clear-cache",
            label: clearing ? "Clearing…" : "Clear Cache",
            action: true,
            disabled: clearing || cachedBytes === 0,
            onPress: clear,
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>{storageNote(cardOut, hasVolumeChoice)}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
