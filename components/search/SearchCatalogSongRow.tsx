import { useMemo } from "react";
import { ActivityIndicator } from "react-native";
import { AddToLibraryButton } from "@/components/library/AddToLibraryButton";
import { SongMediaRow } from "@/components/library/SongMediaRow";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { useAudioPreview } from "@/hooks/library/use-audio-preview";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useColors } from "@/hooks/use-colors";
import { catalogSongRequest } from "@/lib/library-downloads";
import { catalogSongClipId, catalogSongClipPath } from "@/lib/search-results";
import type { CatalogSong } from "@/lib/types/search";

/**
 * A catalog song the Library doesn't have; a tap plays or pauses its clip,
 * and its button adds it. It follows the player itself, as an album's clip
 * rows do.
 */
export function SearchCatalogSongRow({
  song,
  onOpenActions,
  onQueue,
}: {
  song: CatalogSong;
  onOpenActions: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
}) {
  const colors = useColors();
  const { loadingId, toggle } = useAudioPreview();
  const id = catalogSongClipId(song);
  const loading = loadingId === id;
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
      titleAccessory={<PreviewTag />}
      subtitle={[song.artistName, song.albumTitle].filter(Boolean).join(" · ")}
      trailing={
        <>
          {loading ? (
            <ActivityIndicator size="small" color={colors.subtle} />
          ) : null}
          <AddToLibraryButton song={libraryRequest} title={song.title} />
        </>
      }
      onPress={() =>
        void toggle(id, catalogSongClipPath(song), {
          title: song.title,
          artist: song.artistName,
          album: song.albumTitle ?? undefined,
          artwork: song.coverUrl,
        })
      }
      onOpenActions={onOpenActions}
      onQueue={onQueue}
    />
  );
}
