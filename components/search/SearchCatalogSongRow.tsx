import { useMemo } from "react";
import { ActivityIndicator } from "react-native";
import { AddToLibraryButton } from "@/components/library/AddToLibraryButton";
import { SongMediaRow } from "@/components/library/SongMediaRow";
import { PreviewTag } from "@/components/ui/PreviewTag";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { useColors } from "@/hooks/use-colors";
import { catalogSongRequest } from "@/lib/library-downloads";
import { catalogSongPreviewId } from "@/lib/search-results";
import type { CatalogSong } from "@/lib/types/search";

/**
 * A catalog song the Library doesn't have; a tap plays or pauses its preview,
 * and its button adds it.
 */
export function SearchCatalogSongRow({
  song,
  onPress,
  onOpenActions,
  onQueue,
}: {
  song: CatalogSong;
  onPress: () => void;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
}) {
  const colors = useColors();
  const id = catalogSongPreviewId(song);
  const { isLoading } = useTrackPlayback(id);
  const { noPreview, orExplain } = useNoPreview({
    artist: song.artistName,
    title: song.title,
    durationMs: song.durationMs,
  });
  const libraryRequest = useMemo(
    () => ({ request: catalogSongRequest(song) }),
    [song],
  );

  return (
    <SongMediaRow
      playerId={id}
      mbid={song.albumMbid}
      coverUrl={song.coverUrl ?? undefined}
      title={song.title}
      subtitle={song.artistName}
      subtitleLeading={<PreviewTag />}
      dimmed={noPreview}
      trailing={
        <>
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.subtle} />
          ) : null}
          <AddToLibraryButton song={libraryRequest} title={song.title} />
        </>
      }
      onPress={() => orExplain(onPress)}
      onOpenActions={onOpenActions}
      onQueue={noPreview ? undefined : onQueue}
    />
  );
}
