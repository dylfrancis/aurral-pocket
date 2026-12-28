import { StyleSheet, View } from "react-native";
import { formatTime } from "@/components/player/Scrubber";
import {
  AppSheet,
  AppSheetScrollView,
  useTargetSheet,
} from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useLibraryTracks } from "@/hooks/library/use-library-tracks";
import { formatBytes } from "@/lib/offline/format";
import { audioFormatLabel } from "@/lib/player/audio-format";
import { libraryIdsOf, type PlayerTrack } from "@/lib/player/track-item";
import type { Track } from "@/lib/types/library";

export type TrackInfoTarget = {
  title: string;
  artist?: string | null;
  album?: string | null;
  track?: Track | null;
  item: PlayerTrack | null;
};

export function TrackInfoSheet({
  target,
  onClose,
}: {
  target: TrackInfoTarget;
  onClose: () => void;
}) {
  const { sheet } = useTargetSheet(target, onClose);
  const { item } = target;
  const ids = target.track
    ? null
    : (libraryIdsOf(item?.streamPath ?? null) ?? item?.librarySong);
  const { data } = useLibraryTracks(ids?.libraryAlbumId);
  const track =
    target.track ??
    data?.find((entry) => String(entry.id) === ids?.libraryTrackId);
  const duration = track?.durationMs ? track.durationMs / 1000 : item?.duration;
  const file = track?.hasFile ? track : null;
  const format =
    audioFormatLabel(file?.quality, file?.streamFormat) ??
    file?.quality ??
    item?.audioFormat;
  const bitrate = file?.bitrateKbps ?? item?.bitrateKbps;
  const rows: [string, string | undefined | null][] = [
    ["Artist", track?.artistName || target.artist],
    ["Album", target.album],
    [
      "Disc",
      track?.discNumber && track.discNumber > 0
        ? [track.discNumber, track.discTitle].filter(Boolean).join(" · ")
        : track?.discTitle,
    ],
    [
      "Track",
      track && track.trackNumber > 0 ? String(track.trackNumber) : null,
    ],
    ["Duration", duration && duration > 0 ? formatTime(duration) : null],
  ];
  const quality = [
    file?.bitsPerSample && file.bitsPerSample > 0
      ? `${file.bitsPerSample}-bit`
      : null,
    file?.sampleRate && file.sampleRate > 0
      ? `${file.sampleRate / 1000} kHz`
      : null,
  ]
    .filter(Boolean)
    .join(" / ");
  const audio: typeof rows = [
    ["Format", format],
    ["Bitrate", bitrate && bitrate > 0 ? `${bitrate} kbps` : null],
    ["Quality", quality],
    ["File size", file && file.size > 0 ? formatBytes(file.size) : null],
  ];

  return (
    <AppSheet sheet={sheet}>
      <AppSheetScrollView contentContainerStyle={styles.body}>
        <Text variant="caption" accessibilityRole="header">
          Track Info
        </Text>
        <Text selectable style={styles.title}>
          {target.title}
        </Text>
        <InfoRows rows={rows} />
        {audio.some(([, value]) => value) && (
          <>
            <Text accessibilityRole="header" style={styles.heading}>
              {file ? "Library file" : "Audio"}
            </Text>
            <InfoRows rows={audio} />
          </>
        )}
      </AppSheetScrollView>
    </AppSheet>
  );
}

function InfoRows({ rows }: { rows: [string, string | undefined | null][] }) {
  return rows.map(([label, value]) =>
    value ? (
      <View key={label} style={styles.row}>
        <Text variant="subtitle">{label}</Text>
        <Text selectable style={styles.value}>
          {value}
        </Text>
      </View>
    ) : null,
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 20, paddingTop: 8, gap: 10 },
  title: { fontSize: 21, lineHeight: 27, ...Fonts.semiBold, marginBottom: 6 },
  heading: { ...Fonts.semiBold, marginTop: 12 },
  row: { flexDirection: "row", alignItems: "baseline", gap: 16 },
  value: { flex: 1, flexShrink: 1, textAlign: "right" },
});
