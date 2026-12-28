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
import { audioFormatLabel, qualityLabel } from "@/lib/player/audio-format";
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
  const info = track ? file : item?.fileInfo;
  const position = track ?? item?.fileInfo;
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
      position?.discNumber && position.discNumber > 0
        ? [position.discNumber, position.discTitle].filter(Boolean).join(" · ")
        : position?.discTitle,
    ],
    [
      "Track",
      position && position.trackNumber > 0
        ? String(position.trackNumber)
        : null,
    ],
    ["Duration", duration && duration > 0 ? formatTime(duration) : null],
  ];
  const audio: typeof rows = [
    ["Format", format],
    ["Bitrate", bitrate && bitrate > 0 ? `${bitrate} kbps` : null],
    ["Quality", info ? qualityLabel(info) : null],
    ["File size", info && info.size > 0 ? formatBytes(info.size) : null],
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
              {info ? "Library file" : "Audio"}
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
