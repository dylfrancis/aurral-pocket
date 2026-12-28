import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ActionsSheet } from "@/components/actions/ActionsSheet";
import {
  AddToPlaylistSheet,
  useAddToPlaylist,
} from "@/components/flow/AddToPlaylistSheet";
import {
  AddToLibraryAction,
  type LibraryRequest,
} from "@/components/library/AddToLibraryButton";
import { PluginSheetActions } from "@/components/plugins/PluginMenuActions";
import {
  TrackInfoSheet,
  type TrackInfoTarget,
} from "@/components/library/TrackInfoSheet";
import { ShareSheet } from "@/components/share/ShareSheet";
import { useShareSheet } from "@/components/share/use-share-sheet";
import { useTargetSheet, type CloseThen } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Text } from "@/components/ui/Text";
import {
  useDeletableTrackId,
  useDeleteLibraryTrack,
} from "@/hooks/library/use-delete-library-track";
import {
  useIsFavoriteSong,
  useIsFavoriteTrack,
  useToggleFavorite,
} from "@/hooks/library/use-library-favorites";
import type { TrackFavorite } from "@/lib/api/library";
import { useQueueActions } from "@/hooks/library/use-queue-actions";
import { useSongPages } from "@/hooks/library/use-song-pages";
import { useSongSave } from "@/hooks/offline/use-song-save";
import { useLibraryTrackDetails } from "@/hooks/player/use-library-track-details";
import { useStartRadio } from "@/hooks/player/use-start-radio";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import { useIsOffline } from "@/lib/offline/network";
import { hasRadioSeed, radioSeedFor } from "@/lib/player/radio";
import {
  playerTrackShareTarget,
  songShareTarget,
  type ShareTarget,
} from "@/lib/share-links";
import { songPageLinks, type SongPageLinks } from "@/lib/song-links";
import { Fonts } from "@/constants/theme";
import {
  libraryIdsOf,
  libraryTrackItem,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import {
  trackMenuIcon,
  type TrackMenuAction,
  type TrackMenuActionId,
} from "@/components/player/track-menu-types";
import type { SharedPlaylistTrack } from "@/lib/types/flow";
import type { Track } from "@/lib/types/library";
import { useColors } from "@/hooks/use-colors";

/** Actions a page adds below the common ones, such as a playlist's own. */
export type TrackSheetExtras = {
  actions: TrackMenuAction[];
  onAction: (id: TrackMenuActionId) => void;
};

type ItemOptions = {
  /** Shown when there's no playable item to take it from. */
  title?: string;
  extras?: TrackSheetExtras;
  /** A song the Library doesn't have, offered as Add to Library. */
  libraryRequest?: LibraryRequest;
  /**
   * The song's album and artist from its own record, for a playlist track
   * that may not play yet. Otherwise read from the item and its context.
   */
  links?: SongPageLinks;
  /** What Add to Playlist sends, for a track that knows more than its item. */
  playlistTrack?: SharedPlaylistTrack;
};

type TrackOptions = Pick<ItemOptions, "libraryRequest">;

/** A page leaves out the link to itself. */
export type TrackSheetPage = {
  showAlbum?: boolean;
  showArtist?: boolean;
};

/**
 * A library track from an album or the favorites, or a track in the player's
 * shape, such as a playlist's or a song saved on the phone. A playlist track
 * that can't play yet has no item, and offers only its page's own actions,
 * Add to Library and its album and artist.
 */
type TrackActionsTarget = (
  | ({ track: Track; album: PlayerAlbumContext } & TrackOptions)
  | ({ item: PlayerTrack | null; album: PlayerAlbumContext } & ItemOptions)
) &
  TrackSheetPage;

export function useTrackActions({
  showAlbum = true,
  showArtist = true,
}: TrackSheetPage = {}) {
  const [target, setTarget] = useState<TrackActionsTarget | null>(null);

  const open = useCallback(
    (track: Track, album: PlayerAlbumContext, options: TrackOptions = {}) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setTarget({ track, album, ...options, showAlbum, showArtist });
    },
    [showAlbum, showArtist],
  );

  const openItem = useCallback(
    (
      item: PlayerTrack | null,
      album: PlayerAlbumContext,
      options: ItemOptions = {},
    ) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setTarget({ item, album, ...options, showAlbum, showArtist });
    },
    [showAlbum, showArtist],
  );

  const close = useCallback(() => setTarget(null), []);

  return { target, open, openItem, close };
}

/**
 * A library track as a playlist entry. Built in one place, so the playlist
 * sheet's "Already added" mark agrees wherever a library track is added. Null
 * without an artist name, which the server needs.
 */
export function libraryPlaylistTrack(
  track: Track,
  album: PlayerAlbumContext,
): SharedPlaylistTrack | null {
  if (!album.artistName) return null;
  return {
    artistName: album.artistName,
    trackName: track.trackName,
    albumName: album.albumTitle,
    artistMbid: album.artistMbid,
  };
}

/**
 * The playlist and share sheets stay outside the content, because they open
 * once this has closed. So does the delete, which is confirmed then.
 */
export function TrackActionsSheet({
  target,
  onClose,
  onDeleted,
}: {
  target: TrackActionsTarget | null;
  onClose: () => void;
  /** After Delete from Library, for a page the song's album may leave. */
  onDeleted?: () => void;
}) {
  const addToPlaylist = useAddToPlaylist();
  const deleteTrack = useDeleteLibraryTrack(onDeleted);
  const [info, setInfo] = useState<TrackInfoTarget | null>(null);
  const share = useShareSheet();

  return (
    <>
      {target && (
        <TrackActionsContent
          target={target}
          canAddToPlaylist={addToPlaylist.canAddToPlaylist}
          onAddToPlaylist={addToPlaylist.open}
          onInfo={setInfo}
          onShare={share.open}
          deleteTrack={deleteTrack}
          onClose={onClose}
        />
      )}
      <AddToPlaylistSheet
        selection={addToPlaylist.selection}
        onClose={addToPlaylist.close}
      />
      {info && <TrackInfoSheet target={info} onClose={() => setInfo(null)} />}
      <ShareSheet target={share.target} onClose={share.close} />
    </>
  );
}

function TrackActionsContent({
  target,
  canAddToPlaylist,
  onAddToPlaylist,
  onInfo,
  onShare,
  deleteTrack,
  onClose,
}: {
  target: TrackActionsTarget;
  canAddToPlaylist: boolean;
  onAddToPlaylist: (track: SharedPlaylistTrack) => void;
  onInfo: (target: TrackInfoTarget) => void;
  onShare: (target: ShareTarget) => void;
  deleteTrack: ReturnType<typeof useDeleteLibraryTrack>;
  onClose: () => void;
}) {
  const { album } = target;
  const colors = useColors();
  const router = useRouter();
  const offline = useIsOffline();
  const { sheet, closeThen } = useTargetSheet(target, onClose);
  const queue = useQueueActions();
  const songSave = useSongSave();
  const startRadio = useStartRadio();
  const options: ItemOptions = "item" in target ? target : {};
  const { libraryRequest } = target;
  const item = "item" in target ? target.item : null;
  const track = "track" in target ? target.track : null;
  // Search and radio send Library songs with no favorite key, so it's read
  // from the song's album.
  const itemFavorite =
    useLibraryTrackDetails(item?.favorite ? null : item).favorite ??
    item?.favorite ??
    null;
  // Not every list rereads its own stars when a favorite changes, so the
  // row's heart and this action both go by the favorites read once it's in.
  const trackFavorite = track?.identityKey
    ? { kind: "song" as const, key: track.identityKey }
    : null;
  const isTrackFavorite =
    useIsFavoriteSong(
      track && trackFavorite
        ? {
            favorite: trackFavorite,
            libraryTrackId: String(track.id),
            favoriteInList: track.userFavorite,
          }
        : null,
    ) === true;
  const playerTrack = item ?? (track ? libraryTrackItem(track, album) : null);
  // An album's track with no file has no stream path, but is still in the
  // Library.
  const libraryTrackId =
    track?.id ?? libraryIdsOf(item?.streamPath ?? null)?.libraryTrackId;
  const pluginActions = usePluginActions(
    "track",
    libraryTrackId ? { trackIds: [libraryTrackId] } : null,
  );
  const deletableId = useDeletableTrackId(track, item, deleteTrack.canDelete);
  const queueTarget = playerTrack ? { item: playerTrack, album } : null;
  const saveAction = songSave.actionFor(playerTrack);
  const title = item?.title ?? options.title ?? track?.trackName ?? "";
  const quality = item
    ? item.audioFormat
    : track?.hasFile
      ? track.quality
      : null;
  const radioSeed = playerTrack ? radioSeedFor([playerTrack]) : null;
  // As on the web, a station doesn't start with a preview.
  const startTrackRadio =
    playerTrack && radioSeed && hasRadioSeed(radioSeed)
      ? () =>
          startRadio(
            { seed: radioSeed, label: title },
            playerTrack.isPreview ? null : playerTrack,
          )
      : null;
  // A playlist track needs an artist name, so the permission alone is not
  // enough to offer the action.
  const playlistTrack: SharedPlaylistTrack | null = item
    ? (options.playlistTrack ??
      (item.artist
        ? {
            artistName: item.artist,
            trackName: item.title,
            albumName: item.album || null,
            artistMbid: item.artistMbid,
            albumMbid: item.albumMbid,
            trackMbid: item.trackMbid,
          }
        : null))
    : track
      ? libraryPlaylistTrack(track, album)
      : null;
  const pages = useSongPages(options.links ?? songPageLinks(item, album), {
    album: target.showAlbum,
    artist: target.showArtist,
  });
  const albumHref = pages.album?.href;
  const artistHref = pages.artist?.href;
  // The link comes from the server.
  const shareTarget = offline
    ? null
    : track
      ? songShareTarget({
          title: track.trackName,
          artistName: track.artistName || album.artistName,
          albumTitle: album.albumTitle,
          trackMbid: track.mbid,
          albumMbid: album.albumMbid,
          artistMbid: album.artistMbid,
          libraryTrackId: String(track.id),
          ...libraryIdsOf(track.streamPath ?? null),
          durationMs: track.durationMs,
          coverUrl: album.coverPath,
        })
      : item
        ? playerTrackShareTarget(item)
        : playlistTrack
          ? songShareTarget({
              title: playlistTrack.trackName,
              artistName: playlistTrack.artistName,
              albumTitle: playlistTrack.albumName,
              trackMbid: playlistTrack.trackMbid,
              albumMbid: playlistTrack.albumMbid,
              artistMbid: playlistTrack.artistMbid,
            })
          : null;

  return (
    <ActionsSheet sheet={sheet}>
      <View style={styles.sheetTitleRow}>
        <Text variant="subtitle" numberOfLines={1} style={styles.sheetTitle}>
          {title}
        </Text>
        {!!quality && (
          <View
            style={[
              styles.qualityBadge,
              { backgroundColor: `${colors.brand}20` },
            ]}
          >
            <Text
              variant="caption"
              style={[styles.qualityText, { color: colors.brand }]}
            >
              {quality}
            </Text>
          </View>
        )}
      </View>
      {queueTarget ? (
        <>
          <SheetAction
            icon="playNext"
            label="Play Next"
            onPress={closeThen(() => void queue.queueSong(queueTarget, "next"))}
          />
          <SheetAction
            icon="addToQueue"
            label="Add to Queue"
            onPress={closeThen(() => void queue.queueSong(queueTarget, "last"))}
          />
          {startTrackRadio && (
            <SheetAction
              icon="startRadio"
              label="Start Radio"
              onPress={closeThen(() => void startTrackRadio())}
            />
          )}
        </>
      ) : null}
      {libraryRequest ? (
        <AddToLibraryAction song={libraryRequest} closeThen={closeThen} />
      ) : null}
      {canAddToPlaylist && playlistTrack && (
        <SheetAction
          icon="addToPlaylist"
          label="Add to Playlist"
          onPress={closeThen(() => onAddToPlaylist(playlistTrack))}
        />
      )}
      {trackFavorite ? (
        <FavoriteAction
          favorite={trackFavorite}
          isFavorite={isTrackFavorite}
          closeThen={closeThen}
        />
      ) : item && itemFavorite ? (
        <QueuedFavoriteAction
          favorite={itemFavorite}
          trackMbid={item.trackMbid}
          closeThen={closeThen}
        />
      ) : null}
      {saveAction && playerTrack ? (
        <SheetAction
          icon={trackMenuIcon(saveAction)}
          label={saveAction.title}
          disabled={saveAction.disabled}
          onPress={closeThen(() => songSave.run(saveAction.id, playerTrack))}
        />
      ) : null}
      {pages.album ? (
        <SheetAction
          icon="album"
          label="Go to Album"
          // Until the lookups say which page the album has.
          disabled={!albumHref}
          onPress={closeThen(() => albumHref && router.push(albumHref))}
        />
      ) : null}
      {artistHref ? (
        <SheetAction
          icon="artist"
          label="Go to Artist"
          onPress={closeThen(() => router.push(artistHref))}
        />
      ) : null}
      <SheetAction
        icon="info"
        label="Track Info"
        onPress={closeThen(() =>
          onInfo({
            title,
            artist: track
              ? track.artistName || album.artistName
              : item?.artist || playlistTrack?.artistName,
            album: track
              ? album.albumTitle
              : item?.album || playlistTrack?.albumName,
            track,
            item,
          }),
        )}
      />
      {shareTarget ? (
        <SheetAction
          icon="share"
          label="Share…"
          onPress={closeThen(() => onShare(shareTarget))}
        />
      ) : null}
      <PluginSheetActions items={pluginActions} closeThen={closeThen} />
      {options.extras?.actions.map((action) => (
        <SheetAction
          key={action.id}
          icon={trackMenuIcon(action)}
          label={action.title}
          destructive={action.destructive}
          disabled={action.disabled}
          onPress={closeThen(() => options.extras?.onAction(action.id))}
        />
      ))}
      {deletableId ? (
        <SheetAction
          icon="delete"
          label="Delete from Library"
          destructive
          disabled={deleteTrack.isDeleting(deletableId)}
          onPress={closeThen(() =>
            deleteTrack.confirmDelete(deletableId, title),
          )}
        />
      ) : null}
    </ActionsSheet>
  );
}

function FavoriteAction({
  favorite,
  isFavorite,
  closeThen,
}: {
  favorite: TrackFavorite;
  isFavorite: boolean;
  closeThen: CloseThen;
}) {
  const toggleFavorite = useToggleFavorite();
  return (
    <SheetAction
      icon={isFavorite ? "favorited" : "favorite"}
      label={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
      onPress={closeThen(() =>
        toggleFavorite.mutate({ ...favorite, starred: !isFavorite }),
      )}
    />
  );
}

/**
 * A queued track doesn't know whether it's a favorite, so the server's list
 * says, as it does for the player's heart. Held back until it has.
 */
function QueuedFavoriteAction({
  favorite,
  trackMbid,
  closeThen,
}: {
  favorite: TrackFavorite;
  trackMbid: string | null;
  closeThen: CloseThen;
}) {
  const { data: isFavorite, isPending } = useIsFavoriteTrack(
    favorite,
    trackMbid,
  );
  if (isPending || isFavorite === undefined) return null;
  return (
    <FavoriteAction
      favorite={favorite}
      isFavorite={isFavorite}
      closeThen={closeThen}
    />
  );
}

const styles = StyleSheet.create({
  sheetTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 8,
  },
  sheetTitle: {
    // Shrinks before the badge does, so a long name still shows the quality.
    flexShrink: 1,
  },
  qualityBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  qualityText: {
    fontSize: 10,
    ...Fonts.medium,
  },
});
