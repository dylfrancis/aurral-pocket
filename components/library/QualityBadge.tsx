import { StyleSheet } from "react-native";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import {
  audioFormatLabel,
  qualityLabel,
  type TrackAudio,
} from "@/lib/player/audio-format";
import { usePlaybackSettings } from "@/lib/player/playback-settings";

export function QualityBadge({ track }: { track: TrackAudio }) {
  const { showQualityBadges } = usePlaybackSettings();
  const colors = useColors();
  if (!showQualityBadges) return null;
  const label =
    qualityLabel(track.fileInfo ?? track) ||
    track.audioFormat ||
    audioFormatLabel(track.quality, track.streamFormat) ||
    (track.bitrateKbps && track.bitrateKbps > 0
      ? `${track.bitrateKbps} kbps`
      : null);
  if (!label) return null;
  return (
    <Text
      variant="caption"
      numberOfLines={1}
      style={[
        styles.badge,
        { color: colors.brandStrong, borderColor: colors.brand },
      ]}
    >
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    ...Fonts.semiBold,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 5,
    paddingHorizontal: 5,
    fontSize: 10,
    lineHeight: 16,
    maxWidth: "45%",
  },
});
