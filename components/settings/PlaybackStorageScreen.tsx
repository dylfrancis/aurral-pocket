import { FieldGroup, Host } from "@expo/ui";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import {
  CACHE_SIZE_CHOICES,
  FAVORITES_SAVE_CHOICES,
  favoritesSaveAt,
  favoritesSaveValue,
  PREFETCH_CHOICES,
  QUEUE_LIMIT_CHOICES,
  formatAt,
  formatValue,
  profileSummary,
  TRANSCODE_FORMAT_CHOICES,
} from "@/components/settings/playback";
import { SettingsPicker } from "@/components/settings/SettingsPicker";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { useFavoritesSaveChoice } from "@/hooks/offline/use-favorites-save";
import { clearAudioCache, useCachedBytes } from "@/lib/offline/audio-cache";
import { formatBytes } from "@/lib/offline/format";
import { useHasSavedLyrics, useSavedBytes } from "@/lib/offline/saved-library";
import {
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import { CAN_TURN_UP_QUIET_TRACKS } from "@/lib/player/loudness";
import { setGoogleCast } from "@/lib/player/player";

const PLAYBACK_NOTE = [
  "Prefetch keeps the next tracks on your phone while one plays, so a drop in signal doesn’t stop the music.",
  "With Wi-Fi Only, prefetch and offline saves wait for Wi-Fi.",
  "When the queue ends, Autoplay keeps playing similar music from your Library.",
  "Level Loud Tracks turns down tracks Aurral measures as loud.",
  CAN_TURN_UP_QUIET_TRACKS
    ? "Turn Up Quiet Tracks raises quiet ones by up to 6 dB, holding back their loudest peaks."
    : "Quiet tracks stay as they are.",
].join(" ");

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

  const clear = () => {
    setClearing(true);
    clearAudioCache().finally(() => setClearing(false));
  };

  const changeSaveLyrics = (saveLyrics: boolean) => {
    if (saveLyrics || !hasSavedLyrics) {
      setPlaybackSettings({ saveLyrics });
      return;
    }
    const cancel = () => setSaveLyricsKey((key) => key + 1);
    Alert.alert(
      "Delete Saved Lyrics?",
      "Lyrics saved with your offline songs will be deleted. They’ll show only with a connection to your server.",
      [
        { text: "Cancel", style: "cancel", onPress: cancel },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            );
            setPlaybackSettings({ saveLyrics: false });
          },
        },
      ],
      { onDismiss: cancel },
    );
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
          <FieldGroup.SectionFooter>
            <SettingsNote>
              Plays on Cast speakers and TVs on your network. While it’s on,
              Google may collect usage data. After you turn it off, that stops
              once you close Aurral.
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
            <SettingsNote>
              Save Favorites keeps your favorite songs, and albums if you
              choose, on this phone, and saves new favorites as you add them.
              Clearing the cache keeps the track that’s playing and fetches
              again from the next one. What you saved offline stays.
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
