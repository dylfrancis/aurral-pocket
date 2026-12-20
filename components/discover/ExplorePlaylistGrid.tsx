import { StyleSheet, View } from "react-native";
import { useItemActions } from "@/components/actions/item-actions-context";
import { NearCovers } from "@/components/ui/LazyCovers";
import { useOpenEditorialPlaylist } from "@/hooks/discover/use-editorial-playlists";
import { useGridColumns } from "@/hooks/use-grid-columns";
import { useContentWidth } from "@/hooks/use-side-insets";
import type { EditorialPlaylistSummary } from "@/lib/types/search";
import { EditorialCard } from "./EditorialCard";
import { useSourceCaption } from "./playlist-caption";

export const PLAYLIST_GRID_PADDING = 16;
export const PLAYLIST_GRID_GAP = 12;

/** Columns and card width that fill the page between its margins. */
export function usePlaylistGridSize() {
  const width = useContentWidth();
  const columns = useGridColumns(PLAYLIST_GRID_PADDING * 2);
  const size = Math.floor(
    (width - PLAYLIST_GRID_PADDING * 2 - PLAYLIST_GRID_GAP * (columns - 1)) /
      columns,
  );
  return { columns, size };
}

export function ExplorePlaylistCard({
  playlist,
  size,
}: {
  playlist: EditorialPlaylistSummary;
  size: number;
}) {
  const openPlaylist = useOpenEditorialPlaylist();
  const { openPlaylist: openActions } = useItemActions();
  const caption = useSourceCaption()(playlist);
  return (
    <NearCovers>
      <EditorialCard
        name={playlist.name}
        caption={caption.text}
        captionIcon={caption.icon}
        artworkUrl={playlist.artworkUrl}
        size={size}
        onPress={() => openPlaylist(playlist)}
        onLongPress={() => openActions(playlist)}
      />
    </NearCovers>
  );
}

/** A short grid inside a scrolling page, such as a label hub's picks. */
export function ExplorePlaylistGrid({
  playlists,
}: {
  playlists: readonly EditorialPlaylistSummary[];
}) {
  const { size } = usePlaylistGridSize();
  return (
    <View style={styles.grid}>
      {playlists.map((playlist) => (
        <ExplorePlaylistCard
          key={`${playlist.provider}:${playlist.id}`}
          playlist={playlist}
          size={size}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: PLAYLIST_GRID_GAP,
    rowGap: 16,
    paddingHorizontal: PLAYLIST_GRID_PADDING,
    paddingTop: 12,
  },
});
