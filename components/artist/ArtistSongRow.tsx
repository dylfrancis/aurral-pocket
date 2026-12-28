import { QualityBadge } from "@/components/library/QualityBadge";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  AddToLibraryButton,
  type LibraryRequest,
} from "@/components/library/AddToLibraryButton";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { Text } from "@/components/ui/Text";
import { Fonts, UNPLAYABLE_OPACITY } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview, type PreviewedRow } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { previewTrackRequest } from "@/lib/library-downloads";
import type { TrackAudio } from "@/lib/player/audio-format";
import type { TopTrack } from "@/lib/top-tracks";
import type { AlbumTrack } from "@/lib/types/library";

const COVER_SIZE = 44;

/** What a numbered row on an artist's song lists shows. */
export type ArtistSong = {
  key: string;
  title: string;
  album: string | null;
  coverUrl: string | null | undefined;
  albumMbid: string;
  /** Set for a song that plays as a preview, not from a Library file. */
  previewOf: PreviewedRow | null;
  /** A song the Library doesn't have, which the row offers to add. */
  libraryRequest: LibraryRequest | null;
  queueable: boolean;
  audio?: TrackAudio | null;
};

export function topTrackSong(
  { preview, library }: TopTrack,
  artist: { name: string; mbid?: string | null },
): ArtistSong {
  return {
    key: preview.id,
    audio: library,
    title: library?.title ?? preview.title,
    album: library?.album || preview.album,
    coverUrl: library?.artworkUrl ?? preview.artworkUrl,
    albumMbid: library?.albumMbid ?? "",
    previewOf: library
      ? null
      : {
          artist: artist.name,
          title: preview.title,
          durationMs: preview.duration_ms,
        },
    queueable: true,
    libraryRequest: library
      ? null
      : { request: previewTrackRequest(preview, artist) },
  };
}

export function librarySong(track: AlbumTrack): ArtistSong {
  return {
    key: track.id,
    audio: track.hasFile ? track : null,
    title: track.trackName,
    album: track.album?.albumName ?? null,
    coverUrl: track.album?.coverUrl,
    albumMbid: track.album?.mbid ?? "",
    previewOf: null,
    queueable: !!track.streamPath,
    libraryRequest: null,
  };
}

type ArtistSongRowProps = {
  song: ArtistSong;
  number: number;
  /** The list's highest number, which sets how wide the number's slot is. */
  highestNumber: number;
  /** The id the player knows the row's sound by. */
  playerId: string;
  onPress: () => void;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
};

/** The side padding the artist page and Top Tracks give these rows. */
const LIST_MARGIN = 16;

export const ArtistSongRow = React.memo(function ArtistSongRow({
  song,
  number,
  highestNumber,
  playerId,
  onPress,
  onOpenActions,
  onQueue,
}: ArtistSongRowProps) {
  const { isCurrent, isPlaying, isLoading } = useTrackPlayback(playerId);
  const isPreview = song.previewOf !== null;
  const { noPreview, orExplain } = useNoPreview(song.previewOf);

  return (
    <SwipeToQueue
      rowKey={song.key}
      onQueue={song.queueable && !noPreview ? onQueue : undefined}
      bleed={LIST_MARGIN}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isPreview ? `${song.title}, preview` : song.title}
        onPress={() => orExplain(onPress)}
        onLongPress={onOpenActions}
        style={({ pressed }) => [
          styles.row,
          noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
          pressed ? { opacity: 0.7 } : null,
        ]}
      >
        <TrackIndexSlot
          number={number}
          highestNumber={highestNumber}
          isCurrent={isCurrent}
          isPlaying={isPlaying}
          isLoading={isPreview && isLoading}
        />
        <CoverArtImage
          type="album"
          mbid={song.albumMbid}
          coverUrl={song.coverUrl}
          size={COVER_SIZE}
          borderRadius={4}
        />
        <View style={styles.meta}>
          <TrackTitle
            title={song.title}
            isCurrent={isCurrent}
            style={styles.title}
          />
          {isPreview || song.album ? (
            <View style={styles.captionLine}>
              {isPreview ? <PreviewTag /> : null}
              {song.album ? (
                <Text
                  variant="caption"
                  numberOfLines={1}
                  style={styles.caption}
                >
                  {song.album}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        {song.audio ? <QualityBadge track={song.audio} /> : null}
        {song.libraryRequest ? (
          <AddToLibraryButton song={song.libraryRequest} title={song.title} />
        ) : null}
        <TrackMenuButton trackName={song.title} onPress={onOpenActions} />
      </Pressable>
    </SwipeToQueue>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Fonts.medium,
  },
  captionLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  caption: {
    flexShrink: 1,
  },
});
