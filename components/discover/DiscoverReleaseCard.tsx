import React from "react";
import { StyleSheet, Pressable, View } from "react-native";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { Text } from "@/components/ui/Text";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { Fonts } from "@/constants/theme";
import { formatReleaseStatus } from "@/lib/discover/format";
import type { RecentReleaseAlbum } from "@/lib/types/search";
import { useColors } from "@/hooks/use-colors";

export type DiscoverReleaseCardProps = {
  album: RecentReleaseAlbum;
  onPress: () => void;
  /** Opens the album's actions. */
  onLongPress?: () => void;
  /**
   * Fills a grid column, keeping room for every line so the grid's rows line
   * up. A rail's card ends at its text.
   */
  fill?: boolean;
};

export const RELEASE_CARD_WIDTH = 140;

function DiscoverReleaseCardComponent({
  album,
  onPress,
  onLongPress,
  fill,
}: DiscoverReleaseCardProps) {
  const colors = useColors();
  // This card is memoized, so subscribe here: a changed server format has to
  // repaint the release date even when the album prop stays the same.
  useDateTimeFormat();
  const title = album.albumName || album.title || "Untitled";
  const coverMbid = album.releaseGroupMbid;
  const artistMbid = album.artistMbid;
  const status = formatReleaseStatus(album.releaseDate);
  const coverSize = fill ? "fill" : RELEASE_CARD_WIDTH;

  return (
    <Pressable
      style={({ pressed }) => [
        fill ? styles.cardFill : styles.card,
        { opacity: pressed ? 0.7 : 1 },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {coverMbid ? (
        <CoverArtImage
          type="album"
          mbid={coverMbid}
          coverUrl={album.coverUrl}
          hints={{ artistName: album.artistName, albumTitle: title }}
          size={coverSize}
          borderRadius={10}
          // Like the web, show the artist when the album has no cover.
          fallback={
            artistMbid ? (
              <CoverArtImage
                type="artist"
                mbid={artistMbid}
                size={coverSize}
                borderRadius={10}
              />
            ) : undefined
          }
        />
      ) : (
        <View
          style={
            fill
              ? {
                  width: "100%",
                  aspectRatio: 1,
                  borderRadius: 10,
                  backgroundColor: colors.card,
                }
              : {
                  width: RELEASE_CARD_WIDTH,
                  height: RELEASE_CARD_WIDTH,
                  borderRadius: 10,
                  backgroundColor: colors.card,
                }
          }
        />
      )}
      <View style={[styles.info, fill && styles.infoFixed]}>
        <Text
          variant="body"
          style={[styles.title, { color: colors.text, ...Fonts.semiBold }]}
          numberOfLines={2}
        >
          {title}
        </Text>
        <Text
          variant="caption"
          style={[styles.meta, { color: colors.subtle }]}
          numberOfLines={1}
        >
          {album.artistName || "Unknown Artist"}
        </Text>
        {!!status && (
          <Text
            variant="caption"
            style={[styles.status, { color: colors.subtle }]}
            numberOfLines={1}
          >
            {status}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export const DiscoverReleaseCard = React.memo(DiscoverReleaseCardComponent);

const styles = StyleSheet.create({
  card: {
    width: RELEASE_CARD_WIDTH,
  },
  cardFill: {
    flex: 1,
  },
  info: {
    paddingTop: 8,
    gap: 2,
  },
  infoFixed: {
    height: 76,
  },
  title: {
    fontSize: 13,
    lineHeight: 18,
  },
  meta: {
    fontSize: 11,
    lineHeight: 14,
  },
  status: {
    fontSize: 11,
    lineHeight: 14,
  },
});
