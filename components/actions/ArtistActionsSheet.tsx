import { useQueryClient } from "@tanstack/react-query";
import {
  ActionsSheet,
  ActionsSheetHeader,
  HEADER_ART_SIZE,
  PlayShuffleButtons,
  SheetLoading,
  SheetNote,
} from "@/components/actions/ActionsSheet";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { PluginSheetActions } from "@/components/plugins/PluginMenuActions";
import { useTargetSheet, type CloseThen } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useArtistFeedback } from "@/hooks/discover/use-artist-feedback";
import { songsToPlayerTracks } from "@/hooks/library/album-track-context";
import { useDownloadStatuses } from "@/hooks/library/use-download-statuses";
import { useCanonicalArtist } from "@/hooks/library/use-library-artist";
import { useLibraryAlbums } from "@/hooks/library/use-library-albums";
import { useToggleFavorite } from "@/hooks/library/use-library-favorites";
import { readArtistSongs } from "@/hooks/library/use-play-library-songs";
import { useResearchMissingAlbums } from "@/hooks/library/use-research-missing-albums";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { useStartRadio } from "@/hooks/player/use-start-radio";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import { getArtistQueue } from "@/lib/api/library";
import { isValidMbid } from "@/lib/blocklist";
import { notifyError } from "@/lib/feedback";
import { useIsOffline } from "@/lib/offline/network";
import { artistShareTarget, type ShareTarget } from "@/lib/share-links";
import {
  artistPlayerContext,
  queueTracksToPlayerTracks,
} from "@/lib/player/track-item";
import { libraryKeys } from "@/lib/query-keys";

/** An artist as a tile shows it. */
export type ArtistActionsTarget = {
  /** An MBID, or the Library id of an artist without one, as the page takes. */
  ref: string;
  name: string;
  coverUrl?: string | null;
};

/** What the sheet hands to the provider, which outlives it. */
export type ArtistSheetHandoffs = {
  onMatch: (artist: {
    libraryArtistId: string;
    name: string;
    mbid: string | undefined;
  }) => void;
  onAddToLibrary: (artist: { mbid: string; name: string }) => void;
  /** Scans poll from the provider, so the closing toast still shows. */
  onRescan: (artist: { libraryArtistId: string; name: string }) => void;
};

/** Mounted while a tile's long press has a target. */
export function ArtistActionsSheet({
  target,
  handoffs,
  onShare,
  onClose,
}: {
  target: ArtistActionsTarget;
  handoffs: ArtistSheetHandoffs;
  onShare: (target: ShareTarget) => void;
  onClose: () => void;
}) {
  const { sheet, closeThen } = useTargetSheet(target, onClose);

  const offline = useIsOffline();
  // Every metadata read needs the MBID. Only a Library artist has a Library id.
  const mbid = isValidMbid(target.ref) ? target.ref : undefined;
  const { isInLibrary, isLoading, isError } = useLibraryLookup([mbid]);
  const inLibrary = mbid ? isInLibrary(mbid) : true;
  // The artist page's read, so a visit there has it ready.
  const { data: albums } = useLibraryAlbums(
    inLibrary && !offline && !isLoading ? target.ref : undefined,
  );

  return (
    <ActionsSheet sheet={sheet}>
      <ActionsSheetHeader
        art={
          <CoverArtImage
            type="artist"
            mbid={mbid ?? ""}
            coverUrl={target.coverUrl}
            size={HEADER_ART_SIZE}
          />
        }
        title={target.name}
        subtitle={albums ? formatAlbumCount(albums.length) : null}
      />
      {offline ? (
        <SheetNote>Needs a connection.</SheetNote>
      ) : isLoading ? (
        <SheetLoading />
      ) : mbid && isError ? (
        // Without an answer, a Library artist would be offered as new.
        <SheetNote>{"Couldn't check your Library. Try again."}</SheetNote>
      ) : inLibrary ? (
        <LibraryArtistActions
          target={target}
          mbid={mbid}
          handoffs={handoffs}
          onShare={onShare}
          closeThen={closeThen}
        />
      ) : mbid ? (
        <NewArtistActions
          mbid={mbid}
          name={target.name}
          handoffs={handoffs}
          closeThen={closeThen}
        />
      ) : null}
    </ActionsSheet>
  );
}

function LibraryArtistActions({
  target,
  mbid,
  handoffs,
  onShare,
  closeThen,
}: {
  target: ArtistActionsTarget;
  mbid: string | undefined;
  handoffs: ArtistSheetHandoffs;
  onShare: (target: ShareTarget) => void;
  closeThen: CloseThen;
}) {
  const queryClient = useQueryClient();
  const hasPermission = useHasPermission();
  const { name } = target;
  const { data: artist } = useCanonicalArtist(target.ref);
  const { data: albums } = useLibraryAlbums(target.ref);
  const { data: downloadStatuses } = useDownloadStatuses(albums);
  const { missingCount, researchMissing, isResearching } =
    useResearchMissingAlbums(albums, downloadStatuses, {
      mbid: mbid ?? "",
      name,
    });
  const startQueue = useStartQueue();
  const startRadio = useStartRadio();
  const toggleFavorite = useToggleFavorite();
  const pluginActions = usePluginActions("artist", { artistId: target.ref });

  // Read at the tap: each URL carries the session token.
  const play = (shuffled: boolean) =>
    closeThen(() => {
      void (async () => {
        try {
          await playArtist(shuffled);
        } catch (error) {
          notifyError(`Couldn't load ${name}`, error);
        }
      })();
    });
  const playArtist = async (shuffled: boolean) => {
    const items = mbid
      ? queueTracksToPlayerTracks(
          await queryClient.fetchQuery({
            queryKey: libraryKeys.artistQueue(mbid),
            queryFn: () => getArtistQueue(mbid),
          }),
        )
      : songsToPlayerTracks(
          await queryClient.fetchQuery({
            queryKey: libraryKeys.artistSongs(target.ref),
            queryFn: () => readArtistSongs(target.ref),
          }),
          queryClient,
        );
    const context = artistPlayerContext(name, mbid, target.ref);
    await startQueue(items, context, { shuffled });
  };

  const canMatch = hasPermission("editArtistMetadata") && !!artist;
  // As on the artist page: Rescan only for files in the Library or a
  // read-only folder.
  const canRescan = !!artist?.sources?.some(
    (source) => source === "aurral" || source === "readonly",
  );
  const isFavorite = artist?.userFavorite === true;
  const shareTarget = artistShareTarget({
    name,
    artistMbid: mbid,
    // Without an MBID, the page's ref is the Library id.
    libraryArtistId: artist?.id ?? (mbid ? null : target.ref),
    coverUrl: target.coverUrl,
  });

  return (
    <>
      <PlayShuffleButtons
        title={name}
        onPlay={play(false)}
        onShuffle={play(true)}
      />
      <SheetAction
        icon="startRadio"
        label="Start Radio"
        onPress={closeThen(
          () =>
            void startRadio({
              seed: {
                artists: [
                  {
                    id: artist?.id ?? (mbid ? null : target.ref),
                    mbid: mbid ?? null,
                  },
                ],
              },
              label: name,
            }),
        )}
      />
      {artist?.identityKey ? (
        <SheetAction
          icon={isFavorite ? "favorited" : "favorite"}
          label={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
          onPress={closeThen(() =>
            toggleFavorite.mutate({
              kind: "artist",
              key: artist.identityKey!,
              starred: !isFavorite,
            }),
          )}
        />
      ) : null}
      {canMatch ? (
        <SheetAction
          icon="matchArtist"
          label="Match Artist"
          onPress={closeThen(() =>
            handoffs.onMatch({ libraryArtistId: artist.id, name, mbid }),
          )}
        />
      ) : null}
      {canRescan && artist ? (
        <SheetAction
          icon="refresh"
          label="Rescan Files"
          onPress={closeThen(() =>
            handoffs.onRescan({
              libraryArtistId: artist.id,
              name: artist.artistName || name,
            }),
          )}
        />
      ) : null}
      {hasPermission("addAlbum") && mbid && missingCount > 0 ? (
        <SheetAction
          icon="search"
          label={`Re-search Missing (${missingCount})`}
          disabled={isResearching}
          onPress={closeThen(() => researchMissing())}
        />
      ) : null}
      {shareTarget ? (
        <SheetAction
          icon="share"
          label="Share…"
          onPress={closeThen(() => onShare(shareTarget))}
        />
      ) : null}
      <PluginSheetActions items={pluginActions} closeThen={closeThen} />
      {/* The blocklist names artists by MBID. */}
      {mbid ? (
        <FeedbackActions
          mbid={mbid}
          name={name}
          showRatings={false}
          closeThen={closeThen}
        />
      ) : null}
    </>
  );
}

/** An artist the Library lacks: add them, or shape what Discover suggests. */
function NewArtistActions({
  mbid,
  name,
  handoffs,
  closeThen,
}: {
  mbid: string;
  name: string;
  handoffs: ArtistSheetHandoffs;
  closeThen: CloseThen;
}) {
  const hasPermission = useHasPermission();
  return (
    <>
      {hasPermission("addArtist") ? (
        <SheetAction
          icon="addToLibrary"
          label="Add to Library"
          onPress={closeThen(() => handoffs.onAddToLibrary({ mbid, name }))}
        />
      ) : null}
      <FeedbackActions
        mbid={mbid}
        name={name}
        showRatings
        closeThen={closeThen}
      />
    </>
  );
}

function FeedbackActions({
  mbid,
  name,
  showRatings,
  closeThen,
}: {
  mbid: string;
  name: string;
  /** More and Less Like This, offered for artists the Library lacks. */
  showRatings: boolean;
  closeThen: CloseThen;
}) {
  const feedback = useArtistFeedback({ mbid, name }, "artist_actions");
  const isBlocked = feedback.isSet("block_artist");
  return (
    <>
      {showRatings ? (
        <>
          <SheetAction
            icon="moreLikeThis"
            label="More Like This"
            checked={feedback.isSet("more_like_this")}
            disabled={feedback.isPending}
            onPress={closeThen(() => feedback.toggle("more_like_this"))}
          />
          <SheetAction
            icon="lessLikeThis"
            label="Less Like This"
            checked={feedback.isSet("less_like_this")}
            disabled={feedback.isPending}
            onPress={closeThen(() => feedback.toggle("less_like_this"))}
          />
        </>
      ) : null}
      <SheetAction
        icon={isBlocked ? "unblock" : "block"}
        label={isBlocked ? "Unblock Artist" : "Block Artist"}
        destructive={!isBlocked}
        disabled={feedback.isPending}
        onPress={closeThen(() => feedback.toggle("block_artist"))}
      />
    </>
  );
}

function formatAlbumCount(count: number) {
  return count === 1 ? "1 album" : `${count} albums`;
}
