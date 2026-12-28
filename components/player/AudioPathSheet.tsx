import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import {
  AppSheet,
  AppSheetScrollView,
  useSheet,
} from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { Fonts, Radius } from "@/constants/theme";
import { useAudioOutput } from "@/hooks/player/use-audio-output";
import { useLibraryTrackDetails } from "@/hooks/player/use-library-track-details";
import { useColors } from "@/hooks/use-colors";
import { audioFormatLabel, qualityLabel } from "@/lib/player/audio-format";
import {
  assessPath,
  processingLabels,
  type OutputReading,
} from "@/lib/player/audio-path";
import {
  queuedTrack,
  readAudioPath,
  usePlaybackState,
} from "@/lib/player/player";
import type { StreamFormat } from "@/lib/player/player-store";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

function useReading(id: string | null) {
  const [reading, setReading] = useState<OutputReading | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      const next = await readAudioPath().catch(() => undefined);
      if (!live) return;
      setReading(next?.entryId === id ? next : null);
      timer = setTimeout(refresh, 1000);
    }
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id]);
  return reading?.entryId === id ? reading : null;
}

function line(...parts: (string | false | undefined | null)[]) {
  return parts.filter(Boolean).join(" · ") || "Unavailable";
}

function bitrate(value?: number | null) {
  return value && value > 0 ? `${value} kbps` : null;
}

export function AudioPathSheet({
  track,
  stream,
  source,
  remote,
  onDismiss,
}: {
  track: PlayerTrack;
  stream: StreamFormat | null;
  source: "saved" | "cached" | null;
  remote: string | null;
  onDismiss: () => void;
}) {
  const colors = useColors();
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const playing = usePlaybackState() === "playing";
  const route = useAudioOutput();
  const output = useReading(remote ? null : queueEntryId(track));
  const original = remote ? track : queuedTrack(track);
  const { entry } = useLibraryTrackDetails(original, true);
  const file = entry?.hasFile ? entry : undefined;
  const info = file ?? original.fileInfo ?? {};
  const format =
    audioFormatLabel(file?.quality, file?.streamFormat) ??
    (original.transcoded ? null : original.audioFormat);
  const rate =
    file?.bitrateKbps ?? (original.transcoded ? null : original.bitrateKbps);
  const assessment = assessPath({
    ios: IS_IOS,
    source: info,
    stream,
    output,
    playing,
    transcoded: !!track.transcoded,
    remote: !!remote,
  });
  const effects = output ? processingLabels(output) : [];
  const input =
    source === "saved"
      ? "Saved copy"
      : source === "cached"
        ? "Cached copy"
        : "Player input";
  const device = output?.device || route?.name || remote;
  const title = assessment.changed
    ? "Not bit-perfect"
    : assessment.likely
      ? "Likely bit-perfect"
      : "Bit-perfect unverified";
  return (
    <AppSheet sheet={sheet}>
      <AppSheetScrollView contentContainerStyle={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          Audio Path
        </Text>
        <Text variant="caption" numberOfLines={2}>
          {line(track.title, track.artist)}
        </Text>
        <View style={[styles.verdict, { backgroundColor: colors.card }]}>
          <Text
            style={[
              styles.strong,
              { color: assessment.changed ? colors.warning : colors.text },
            ]}
          >
            {title}
          </Text>
          <Text variant="caption">{assessment.reason}</Text>
        </View>
        <Stage
          icon="song"
          label="Source file"
          value={line(format, qualityLabel(info), bitrate(rate))}
        />
        <Stage
          icon="flow"
          label={input}
          value={
            stream
              ? line(
                  stream.codec,
                  qualityLabel(stream),
                  bitrate(stream.bitrateKbps),
                )
              : line(track.audioFormat, bitrate(track.bitrateKbps))
          }
          note={line(
            track.transcoded && "Transcoded",
            stream ? "Stream metadata" : "Reported metadata",
          )}
        />
        <Stage
          icon="customFlow"
          label="Player processing"
          value={
            output
              ? effects.join(" · ") || "Unity gain · Flat EQ"
              : "Unavailable"
          }
        />
        <Stage
          icon="speaker"
          label={
            remote
              ? "Receiver"
              : IS_IOS
                ? "iOS audio session"
                : "Android AudioTrack"
          }
          value={
            output
              ? line(
                  qualityLabel(output),
                  output.channels > 0 && `${output.channels} ch`,
                )
              : "Unavailable"
          }
          note={
            output && output.systemVolume >= 0
              ? `System volume ${Math.round(output.systemVolume * 100)}%`
              : undefined
          }
        />
        <Stage
          icon="headphones"
          label="Output"
          value={line(device, output?.transport)}
          last
        />
        <Text variant="caption">
          {IS_IOS && !remote && "The iOS mixer is excluded from this check. "}
          {IS_IOS &&
            !remote &&
            !!stream?.sampleRate &&
            !!output?.sampleRate &&
            stream.sampleRate !== output.sampleRate &&
            `The iOS session runs at ${output.sampleRate / 1000} kHz while the stream is ${stream.sampleRate / 1000} kHz. `}
          External DAC processing is excluded. This check cannot prove sample
          identity.
        </Text>
      </AppSheetScrollView>
    </AppSheet>
  );
}

function Stage({
  icon,
  label,
  value,
  note,
  last,
}: {
  icon: IconKey;
  label: string;
  value: string;
  note?: string;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={styles.stage}>
      <View style={styles.rail}>
        <View style={[styles.icon, { backgroundColor: colors.brandMuted }]}>
          <AppIcon name={icon} color={colors.brandStrong} size={17} />
        </View>
        {!last && (
          <View style={[styles.link, { backgroundColor: colors.separator }]} />
        )}
      </View>
      <View style={styles.detail}>
        <Text variant="caption">{label}</Text>
        <Text style={styles.strong}>{value}</Text>
        {note && <Text variant="caption">{note}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 22 },
  title: { ...Fonts.bold, fontSize: 22, lineHeight: 30, marginBottom: 2 },
  verdict: {
    borderRadius: Radius.compact,
    padding: 14,
    gap: 5,
    marginVertical: 16,
  },
  strong: { ...Fonts.semiBold },
  stage: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center" },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  link: { flex: 1, width: 1.5 },
  detail: { flex: 1, flexShrink: 1, gap: 2, paddingBottom: 16 },
});
