import { Chip } from "@/components/ui/Chip";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useAddEditorialPlaylist } from "@/hooks/discover/use-editorial-playlists";
import { useOpenPlaylist } from "@/hooks/flow/use-open-playlist";
import type { TrendingSongsChart } from "@/lib/types/search";

export function SaveChartButton({ songs }: { songs: TrendingSongsChart }) {
  const hasPlaylistAccess = useHasPermission()("accessPlaylists");
  const save = useAddEditorialPlaylist("deezer", songs.playlistId);
  const openPlaylist = useOpenPlaylist();

  if (!hasPlaylistAccess) return null;

  const { libraryPlaylistId } = songs;
  if (libraryPlaylistId) {
    return (
      <Chip
        label="Open in Library"
        icon="openInLibrary"
        variant="brand"
        size="md"
        onPress={() => void openPlaylist(libraryPlaylistId)}
      />
    );
  }

  return (
    <Chip
      label="Save as Playlist"
      icon="addToPlaylist"
      variant="brand"
      size="md"
      loading={save.isPending}
      onPress={() => save.mutate()}
    />
  );
}
