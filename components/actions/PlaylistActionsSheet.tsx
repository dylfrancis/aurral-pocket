import { useMemo } from "react";
import {
  ActionsSheet,
  ActionsSheetHeader,
  HEADER_ART_SIZE,
  PlayShuffleButtons,
  SheetLoading,
  SheetNote,
} from "@/components/actions/ActionsSheet";
import { EditorialArtwork } from "@/components/discover/EditorialArtwork";
import { useTargetSheet, type CloseThen } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useHasUserAccount } from "@/hooks/share/use-share-links";
import {
  useAddEditorialPlaylist,
  useEditorialPlaylist,
} from "@/hooks/discover/use-editorial-playlists";
import { usePlaylistDownloads } from "@/hooks/discover/use-playlist-downloads";
import { useOpenPlaylist } from "@/hooks/flow/use-open-playlist";
import { useQueueActions } from "@/hooks/library/use-queue-actions";
import { useEditorialPlayback } from "@/hooks/discover/use-editorial-rows";
import {
  editorialContext,
  editorialQueue,
  editorialRows,
} from "@/lib/discover/editorial-queue";
import { formatTrackCount } from "@/lib/discover/format";
import { useIsOffline } from "@/lib/offline/network";
import { playlistShareTarget, type ShareTarget } from "@/lib/share-links";
import type {
  EditorialPlaylist,
  EditorialPlaylistSummary,
} from "@/lib/types/search";

/** A Discover playlist as its card shows it: Made for You, or an editor's. */
export type PlaylistActionsTarget = EditorialPlaylistSummary;

/** Mounted while a card's long press has a target. */
export function PlaylistActionsSheet({
  target,
  onShare,
  onClose,
}: {
  target: PlaylistActionsTarget;
  onShare: (target: ShareTarget) => void;
  onClose: () => void;
}) {
  const { sheet, closeThen } = useTargetSheet(target, onClose);

  const offline = useIsOffline();
  // The page's read, so a visit there has it ready.
  const {
    data: playlist,
    isPending,
    isError,
  } = useEditorialPlaylist(target.provider, target.id);
  const caption = [formatTrackCount(target.trackCount), target.curator]
    .filter(Boolean)
    .join(" · ");

  return (
    <ActionsSheet sheet={sheet}>
      <ActionsSheetHeader
        art={
          <EditorialArtwork
            name={target.name}
            coverUrl={target.artworkUrl}
            size={HEADER_ART_SIZE}
            radius={6}
          />
        }
        title={target.name}
        subtitle={caption}
      />
      {offline ? (
        <SheetNote>Needs a connection.</SheetNote>
      ) : playlist ? (
        <PlaylistActions
          target={target}
          playlist={playlist}
          onShare={onShare}
          closeThen={closeThen}
        />
      ) : isPending ? (
        <SheetLoading />
      ) : isError ? (
        <SheetNote>{"Couldn't load this playlist."}</SheetNote>
      ) : null}
    </ActionsSheet>
  );
}

function PlaylistActions({
  target,
  playlist,
  onShare,
  closeThen,
}: {
  target: PlaylistActionsTarget;
  playlist: EditorialPlaylist;
  onShare: (target: ShareTarget) => void;
  closeThen: CloseThen;
}) {
  const hasPermission = useHasPermission();
  const hasAccount = useHasUserAccount();
  const queue = useQueueActions();
  const addPlaylist = useAddEditorialPlaylist(target.provider, target.id);
  const openInLibrary = useOpenPlaylist();
  const context = editorialContext(playlist);
  const items = useMemo(() => editorialRows(playlist), [playlist]);
  const { play } = useEditorialPlayback(items, context);
  // A song asked for on the page is asked for again here; the server reuses
  // the request it has.
  const downloads = usePlaylistDownloads(items);
  // Aurral shares only playlists in the Library, so this shares that copy.
  const shareTarget =
    hasAccount && hasPermission("accessPlaylists") && playlist.libraryPlaylistId
      ? // Its Library copy's count isn't known here, so none is shown.
        playlistShareTarget(
          { id: playlist.libraryPlaylistId, name: playlist.name },
          { coverUrl: target.artworkUrl },
        )
      : null;

  return (
    <>
      <PlayShuffleButtons
        title={playlist.name}
        onPlay={closeThen(() => play({ shuffled: false }))}
        onShuffle={closeThen(() => play({ shuffled: true }))}
      />
      <SheetAction
        icon="playNext"
        label="Play Next"
        onPress={closeThen(
          () => void queue.playItemsNext(editorialQueue(items), context),
        )}
      />
      <SheetAction
        icon="addToQueue"
        label="Add to Queue"
        onPress={closeThen(
          () => void queue.addItemsToQueue(editorialQueue(items), context),
        )}
      />
      {hasPermission("accessPlaylists") ? (
        playlist.libraryPlaylistId ? (
          <SheetAction
            icon="openInLibrary"
            label="Open in Library"
            onPress={closeThen(
              () => void openInLibrary(playlist.libraryPlaylistId!),
            )}
          />
        ) : (
          <SheetAction
            icon="addToLibrary"
            label="Add to Library"
            disabled={addPlaylist.isPending}
            onPress={closeThen(() => addPlaylist.mutate())}
          />
        )
      ) : null}
      {hasPermission("addAlbum") && downloads.missingCount > 0 ? (
        <SheetAction
          icon="download"
          label={`Download Missing Songs (${downloads.missingCount})`}
          disabled={downloads.isDownloadingMissing}
          onPress={closeThen(downloads.downloadMissing)}
        />
      ) : null}
      {shareTarget ? (
        <SheetAction
          icon="share"
          label="Share…"
          onPress={closeThen(() => onShare(shareTarget))}
        />
      ) : null}
    </>
  );
}
