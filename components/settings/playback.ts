import type { SettingsPickerOption } from "@/components/settings/settings-controls";
import type { FavoritesSaveMode } from "@/lib/offline/saved-library";
import type { StorageVolume } from "@/lib/offline/storage-volumes";
import {
  CACHE_SIZE_OPTIONS,
  CAST_QUALITIES,
  PREFETCH_OPTIONS,
  QUEUE_LIMIT_OPTIONS,
  type CastQuality,
} from "@/lib/player/playback-settings";
import {
  supportsTranscodeFormat,
  TRANSCODE_BITRATES,
  TRANSCODE_FORMATS,
  TRANSCODE_OUTPUT,
  transcodeKbps,
  type TranscodeFormat,
  type TranscodeProfile,
} from "@/lib/player/transcoding";

function trackCountLabel(count: number): string {
  return count === 1 ? "1 Track" : `${count} Tracks`;
}

export const PREFETCH_CHOICES: SettingsPickerOption[] = PREFETCH_OPTIONS.map(
  (value) => ({ value, label: value === 0 ? "Off" : trackCountLabel(value) }),
);

export const QUEUE_LIMIT_CHOICES: SettingsPickerOption[] =
  QUEUE_LIMIT_OPTIONS.map((value) => ({
    value,
    label: value === 0 ? "No Limit" : trackCountLabel(value),
  }));

/** Whole sizes, as "1 GB" rather than formatBytes's "1.0 GB". */
export const CACHE_SIZE_CHOICES: SettingsPickerOption[] =
  CACHE_SIZE_OPTIONS.map((value) => ({
    value,
    label: value >= 1e9 ? `${value / 1e9} GB` : `${value / 1e6} MB`,
  }));

const CAST_QUALITY_LABELS: Record<CastQuality, string> = {
  automatic: "Automatic",
  original: "Original",
  mp3: "MP3 320",
};

export const CAST_QUALITY_CHOICES: SettingsPickerOption[] = CAST_QUALITIES.map(
  (quality, value) => ({ value, label: CAST_QUALITY_LABELS[quality] }),
);

export function castQualityValue(quality: CastQuality): number {
  return CAST_QUALITIES.indexOf(quality);
}

export function castQualityAt(value: number): CastQuality {
  return CAST_QUALITIES[value] ?? "automatic";
}

function formatChoices(unconvertedLabel: string): SettingsPickerOption[] {
  return [
    { value: 0, label: unconvertedLabel },
    ...TRANSCODE_FORMATS.flatMap((format, index) =>
      supportsTranscodeFormat(format)
        ? [{ value: index + 1, label: TRANSCODE_OUTPUT[format].label }]
        : [],
    ),
  ];
}

export const TRANSCODE_FORMAT_CHOICES = formatChoices("Server Default");

/** Offline saves keep the original file, not a stream. */
export const SAVE_FORMAT_CHOICES = formatChoices("Original");

/** The bitrates a format converts at. */
export function bitrateChoices(
  format: TranscodeFormat | null,
): SettingsPickerOption[] {
  return TRANSCODE_BITRATES.filter(
    (kbps) => transcodeKbps(format, kbps) === kbps,
  ).map((value) => ({ value, label: `${value} kbps` }));
}

export function formatValue(format: TranscodeFormat | null): number {
  return format && supportsTranscodeFormat(format)
    ? TRANSCODE_FORMATS.indexOf(format) + 1
    : 0;
}

export function formatAt(value: number): TranscodeFormat | null {
  return TRANSCODE_FORMATS[value - 1] ?? null;
}

export function profileSummary(
  { format, kbps }: TranscodeProfile,
  unconvertedLabel = "Server Default",
): string {
  return format && supportsTranscodeFormat(format)
    ? `${TRANSCODE_OUTPUT[format].label} · ${transcodeKbps(format, kbps)} kbps`
    : unconvertedLabel;
}

const FAVORITES_SAVES: readonly (FavoritesSaveMode | null)[] = [
  null,
  "songs",
  "songs-and-albums",
];

export const FAVORITES_SAVE_CHOICES: SettingsPickerOption[] = [
  { value: 0, label: "Off" },
  { value: 1, label: "Songs" },
  { value: 2, label: "Songs and Albums" },
];

export function favoritesSaveValue(mode: FavoritesSaveMode | null): number {
  return FAVORITES_SAVES.indexOf(mode);
}

export function favoritesSaveAt(value: number): FavoritesSaveMode | null {
  return FAVORITES_SAVES[value] ?? null;
}

/**
 * Internal storage, each SD card that's in, then the chosen card if it's out.
 * `ids[value]` is a choice's card id, null for internal storage.
 */
export function saveVolumeChoices(
  volumes: readonly StorageVolume[],
  chosen: string | null,
): { options: SettingsPickerOption[]; ids: (string | null)[]; value: number } {
  const ids: (string | null)[] = [null, ...volumes.map((volume) => volume.id)];
  const labels = ["Internal Storage", ...volumes.map((volume) => volume.label)];
  if (chosen !== null && !ids.includes(chosen)) {
    ids.push(chosen);
    labels.push("SD Card (Removed)");
  }
  return {
    options: labels.map((label, value) => ({ value, label })),
    ids,
    value: Math.max(0, ids.indexOf(chosen)),
  };
}
