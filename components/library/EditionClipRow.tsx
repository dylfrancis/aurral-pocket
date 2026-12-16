import React, { useMemo } from "react";
import { ActivityIndicator } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import {
  AddToLibraryButton,
  type LibraryRequest,
} from "@/components/library/AddToLibraryButton";
import { AlbumTrackRow } from "@/components/library/AlbumTrackRow";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import { useCanAddSongs } from "@/hooks/library/use-add-track-to-library";
import { useAudioPreview } from "@/hooks/library/use-audio-preview";
import type { EditionTrack } from "@/hooks/library/use-edition-tracks";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { useColors } from "@/hooks/use-colors";
import { editionTrackArtist } from "@/lib/editions";
import {
  editionTrackRequest,
  libraryTrackRequest,
  type RequestAlbum,
} from "@/lib/library-downloads";
import type { Track } from "@/lib/types/library";

/**
 * A track the edition lists that the Library has no file for; a tap plays its
 * clip, and its button adds the song. It follows the player itself, since
 * clip state changes every tick.
 */
export const EditionClipRow = React.memo(function EditionClipRow({
  track,
  highestNumber,
  numberWidth,
  album,
  libraryTrack = null,
  artwork,
  onOpenActions,
  onQueue,
}: {
  track: EditionTrack;
  /** The list's highest number, which sets how wide the number's slot is. */
  highestNumber: number;
  /** The slot's measured width, when not all the list's numbers are digits. */
  numberWidth?: number;
  album: RequestAlbum;
  /** The Library's copy, when it lists the track without a file. */
  libraryTrack?: Track | null;
  artwork: string | null;
  onOpenActions: (track: EditionTrack, song: LibraryRequest) => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (track: EditionTrack, place: QueuePlace) => void;
}) {
  const colors = useColors();
  const { playingId, loadingId, toggle } = useAudioPreview();
  const { isCurrent } = useTrackPlayback(track.id);
  const isPlaying = playingId === track.id;
  const isLoading = loadingId === track.id;
  const hasClip = !!track.preview_url;
  // A track the Library lists is monitored in its album, not fetched alone.
  const libraryRequest = useMemo<LibraryRequest>(
    () => ({
      request: libraryTrack
        ? libraryTrackRequest(libraryTrack, album)
        : editionTrackRequest(track, album),
    }),
    [track, album, libraryTrack],
  );
  const onPress = () => {
    if (!track.preview_url) return;
    void toggle(track.id, track.preview_url, {
      title: track.title,
      artist: editionTrackArtist(track, album.artistName),
      album: album.albumTitle,
      artwork,
    });
  };
  // Without a clip, the sheet would hold only Add to Library.
  const canAddSongs = useCanAddSongs();
  const openActions =
    hasClip || canAddSongs
      ? () => onOpenActions(track, libraryRequest)
      : undefined;
  const tint = isPlaying ? colors.brand : colors.subtle;

  return (
    <SwipeToQueue
      rowKey={track.id}
      onQueue={
        hasClip && onQueue ? (place) => onQueue(track, place) : undefined
      }
    >
      <AlbumTrackRow
        leading={
          <TrackIndexSlot
            number={track.trackNumber}
            highestNumber={highestNumber}
            numberWidth={numberWidth}
            isCurrent={isCurrent}
            isPlaying={isPlaying}
          />
        }
        title={track.title}
        // Grey, as a Library track with no file is.
        titleStyle={{ color: colors.subtle }}
        popular={track.popular}
        active={isCurrent}
        trailing={
          <>
            {isLoading ? (
              <ActivityIndicator size="small" color={colors.subtle} />
            ) : hasClip ? (
              <AppIcon
                name={isPlaying ? "pauseClip" : "playClip"}
                size={16}
                color={tint}
              />
            ) : null}
            <AddToLibraryButton song={libraryRequest} title={track.title} />
          </>
        }
        onMenuPress={openActions}
        onLongPress={openActions}
        // It sits among Library tracks, so its Add to Library and ⋯ line up
        // with theirs.
        holdMenuSpace
        onPress={hasClip ? onPress : undefined}
        accessibilityRole={hasClip ? "button" : undefined}
        accessibilityLabel={
          hasClip
            ? `${isPlaying ? "Pause" : "Preview"} ${track.title}`
            : `${track.title}, not in your Library`
        }
      />
    </SwipeToQueue>
  );
});
