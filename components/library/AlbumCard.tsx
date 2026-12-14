import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SavedMark, albumSavedId } from "@/components/offline/SavedMark";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "./CoverArtImage";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { formatAlbumTrackCount, formatReleaseWait } from "@/lib/album-status";
import { Fonts } from "@/constants/theme";
import type { Album, DownloadStatusValue } from "@/lib/types/library";
import { releaseYear } from "@/lib/date-time";
import { useColors } from "@/hooks/use-colors";

export const ALBUM_CARD_WIDTH = 150;

const STATUS_LABELS: Record<string, string> = {
  adding: "Adding...",
  searching: "Searching...",
  downloading: "Downloading...",
  moving: "Moving...",
  processing: "Processing...",
  queued: "Queued",
  blocked: "Needs attention",
  cancelled: "Cancelled",
  failed: "Failed",
};

type AlbumCardProps = {
  album: Album;
  onPress: () => void;
  /** Opens the album's actions. */
  onLongPress?: () => void;
  fill?: boolean;
  downloadStatus?: DownloadStatusValue;
  /** Adds the artist under the album name, for grids that mix artists. */
  showArtist?: boolean;
  /** The save this card stands for, when a list draws saves. */
  savedId?: string;
  /** The album's kind after its track count, in a row that mixes kinds. */
  kindLabel?: string;
};

export const AlbumCard = React.memo(function AlbumCard({
  album,
  onPress,
  onLongPress,
  fill,
  downloadStatus,
  showArtist = false,
  savedId,
  kindLabel,
}: AlbumCardProps) {
  const colors = useColors();
  // This card is memoized, so subscribe here: a changed server format has to
  // repaint the release date even when the album props stay the same.
  useDateTimeFormat();

  const year = releaseYear(album.releaseDate);

  const { trackCount, trackFileCount } = album.statistics;
  const partial = (trackFileCount ?? trackCount) < trackCount;
  const statusLabel =
    downloadStatus && partial ? STATUS_LABELS[downloadStatus] : undefined;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        fill ? styles.containerFill : styles.container,
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <CoverArtImage
        type="album"
        mbid={album.mbid}
        coverUrl={album.coverUrl}
        size={fill ? "fill" : ALBUM_CARD_WIDTH}
        borderRadius={10}
      />
      <View style={styles.meta}>
        <Text variant="body" numberOfLines={2} style={styles.albumName}>
          {album.albumName}
        </Text>
        {showArtist && (
          <Text variant="caption" numberOfLines={1}>
            {album.artistName || "Unknown Artist"}
          </Text>
        )}
        {downloadStatus === "unreleased" && partial ? (
          // The date already names the year, and a card is too narrow for
          // the track count beside it.
          <Text variant="caption" numberOfLines={1}>
            {formatReleaseWait(album.releaseDate)}
          </Text>
        ) : (
          <Text variant="caption" numberOfLines={1}>
            <SavedMark
              kind="album"
              id={savedId ?? albumSavedId(album)}
              size={12}
              inline
            />
            {year && `${year} · `}
            <Text
              variant="caption"
              style={partial ? { color: colors.warning } : undefined}
            >
              {formatAlbumTrackCount(trackCount, trackFileCount)}
            </Text>
            {kindLabel ? ` · ${kindLabel}` : null}
            {statusLabel ? (
              <Text
                variant="caption"
                style={{
                  color:
                    downloadStatus === "failed" ? colors.error : colors.subtle,
                }}
              >
                {` · ${statusLabel}`}
              </Text>
            ) : null}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: {
    width: ALBUM_CARD_WIDTH,
    marginRight: 12,
  },
  containerFill: {
    flex: 1,
  },
  meta: {
    paddingTop: 6,
    gap: 2,
  },
  albumName: {
    ...Fonts.medium,
    fontSize: 13,
    lineHeight: 17,
  },
});
