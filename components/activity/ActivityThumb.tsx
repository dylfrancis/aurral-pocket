import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import type { IconKey } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import { activityArtistMbid, type ActivityItem } from "@/lib/types/activity";
import { ReviewPreviewThumb } from "./ReviewPreviewThumb";

const KIND_ICONS: Record<string, IconKey> = {
  artist_added: "artist",
  track_download: "song",
  album_requested: "album",
  album_download: "album",
  missing_track_search: "search",
};

type ActivityThumbProps = {
  item: ActivityItem;
  /** Aurral plays a track awaiting review only to users with playlist access. */
  canPreview: boolean;
};

/** An entry's artwork, which plays the download of a track awaiting review. */
export function ActivityThumb({ item, canPreview }: ActivityThumbProps) {
  const colors = useColors();
  const artistMbid = activityArtistMbid(item);

  const artwork = artistMbid ? (
    <CoverArtImage type="artist" mbid={artistMbid} size={56} />
  ) : (
    <View style={[styles.placeholder, { backgroundColor: colors.separator }]}>
      <AppIcon
        name={KIND_ICONS[item.kind ?? ""] ?? "song"}
        size={22}
        color={colors.subtle}
      />
    </View>
  );

  if (!canPreview || item.status !== "blocked" || !item.jobId) {
    return <View style={styles.thumb}>{artwork}</View>;
  }
  return (
    <ReviewPreviewThumb
      preview={{
        jobId: item.jobId,
        filename: item.sourceFilename,
        title: item.trackName || item.sourceFilename || item.title,
        artist: item.artistName || "Unknown Artist",
        album: item.albumName ?? "",
      }}
      artistMbid={artistMbid}
    >
      {artwork}
    </ReviewPreviewThumb>
  );
}

const styles = StyleSheet.create({
  thumb: {
    width: 56,
    height: 56,
  },
  placeholder: {
    width: 56,
    height: 56,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
});
