import type { ReactNode } from "react";
import { useItemActions } from "@/components/actions/item-actions-context";
import { useOpenEditorialPlaylist } from "@/hooks/discover/use-editorial-playlists";
import type { EditorialPlaylistSummary } from "@/lib/types/search";
import { EditorialCard } from "./EditorialCard";
import { EDITORIAL_CARD_SIZE, EditorialRail } from "./EditorialRail";
import { trackCountCaption, type PlaylistCaption } from "./playlist-caption";
import { ViewAllCard } from "./ViewAllCard";

type Props = {
  title: string;
  playlists: readonly EditorialPlaylistSummary[];
  onViewAll?: () => void;
  caption?: (playlist: EditorialPlaylistSummary) => PlaylistCaption;
  /** Beside the title, such as a button. */
  trailing?: ReactNode;
};

export function EditorialPlaylistRail({
  title,
  playlists,
  onViewAll,
  caption = trackCountCaption,
  trailing,
}: Props) {
  const openPlaylist = useOpenEditorialPlaylist();
  const { openPlaylist: openActions } = useItemActions();

  return (
    <EditorialRail title={title} onNavigate={onViewAll} trailing={trailing}>
      {playlists.map((playlist) => {
        const { icon, text } = caption(playlist);
        return (
          <EditorialCard
            key={`${playlist.provider}:${playlist.id}`}
            name={playlist.name}
            caption={text}
            captionIcon={icon}
            artworkUrl={playlist.artworkUrl}
            size={EDITORIAL_CARD_SIZE}
            onPress={() => openPlaylist(playlist)}
            onLongPress={() => openActions(playlist)}
          />
        );
      })}
      {onViewAll ? (
        <ViewAllCard size={EDITORIAL_CARD_SIZE} onPress={onViewAll} />
      ) : null}
    </EditorialRail>
  );
}
