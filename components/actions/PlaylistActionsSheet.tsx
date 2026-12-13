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
import type { EditorialTrackItem } from "@/components/discover/EditorialTrackRow";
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
import { useStartQueue } from "@/hooks/player/use-start-queue";
import {
  editorialContext,
  editorialQueue,
} from "@/lib/discover/editorial-queue";
import { formatTrackCount } from "@/lib/discover/format";
import { notifyError } from "@/lib/feedback";
import { useIsOffline } from "@/lib/offline/network";
import { playlistShareTarget, type ShareTarget } from "@/lib/share-links";
import type { PlayerTrack } from "@/lib/player/track-item";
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
          songs={editorialQueue(playlist)}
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
  songs,
  playlist,
  onShare,
  closeThen,
}: {
  target: PlaylistActionsTarget;
  /** The playlist's songs the Library has, which are all that play. */
  songs: PlayerTrack[];
  playlist: EditorialPlaylist;
  onShare: (target: ShareTarget) => void;
  closeThen: CloseThen;
}) {
  const hasPermission = useHasPermission();
  const hasAccount = useHasUserAccount();
  const startQueue = useStartQueue();
  const queue = useQueueActions();
  const addPlaylist = useAddEditorialPlaylist(target.provider, target.id);
  const openInLibrary = useOpenPlaylist();
  const context = editorialContext(playlist);
  const items = useMemo<EditorialTrackItem[]>(
    () =>
      playlist.tracks.map((track, index) => ({
        id: `${target.provider}-${target.id}-${index}`,
        track,
      })),
    [playlist.tracks, target.provider, target.id],
  );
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

  // Nothing else plays, so with none of its songs the sheet says why.
  const withSongs = (run: (songs: PlayerTrack[]) => unknown) =>
    closeThen(() => {
      if (songs.length === 0) {
        notifyError("None of these songs are in your Library");
        return;
      }
      void run(songs);
    });

  return (
    <>
      <PlayShuffleButtons
        title={playlist.name}
        onPlay={withSongs((list) =>
          startQueue(list, context, { shuffled: false }),
        )}
        onShuffle={withSongs((list) =>
          startQueue(list, context, { shuffled: true }),
        )}
      />
      <SheetAction
        icon="playNext"
        label="Play Next"
        onPress={withSongs((list) => queue.playItemsNext(list, context))}
      />
      <SheetAction
        icon="addToQueue"
        label="Add to Queue"
        onPress={withSongs((list) => queue.addItemsToQueue(list, context))}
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
