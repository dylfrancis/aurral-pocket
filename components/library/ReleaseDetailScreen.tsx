import { Fragment, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import * as Haptics from "expo-haptics";

import { DetailHero } from "@/components/detail/DetailHero";
import { ListStatus } from "@/components/detail/ListStatus";
import { ScrollHeaderTitle } from "@/components/detail/ScrollHeaderTitle";
import {
  AddToPlaylistSheet,
  useAddToPlaylist,
} from "@/components/flow/AddToPlaylistSheet";
import { AlbumSearchStatusBadge } from "@/components/search/AlbumSearchStatusBadge";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { PlayRow } from "@/components/ui/PlayRow";
import { Text } from "@/components/ui/Text";
import { AddToLibraryAction, type LibraryRequest } from "./AddToLibraryButton";
import { CoverArtImage } from "./CoverArtImage";
import { DiscHeading } from "./DiscHeading";
import { EditionPicker } from "./EditionPicker";
import { PreviewTrackRow } from "./PreviewTrackRow";
import { useAddAlbum } from "@/hooks/library/use-add-album";
import { useCanAddSongs } from "@/hooks/library/use-add-track-to-library";
import { useCoverArtUrl } from "@/hooks/library/use-cover-art-url";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useAlbumEditions } from "@/hooks/library/use-album-editions";
import {
  useStartQueue,
  type StartQueueOptions,
} from "@/hooks/player/use-start-queue";
import {
  useEditionTracks,
  type EditionTrack,
} from "@/hooks/library/use-edition-tracks";
import { albumLookupQueryOptions } from "@/hooks/search/use-library-album-lookup";
import { discHeadings, discOf } from "@/lib/album-discs";
import { editionPreviewId, editionPreviewItem } from "@/lib/editions";
import { useIsOffline } from "@/lib/offline/network";
import { togglePlayback, useCurrentTrack } from "@/lib/player/player";
import { isSongOf, type PlayerAlbumContext } from "@/lib/player/track-item";
import {
  editionTrackRequest,
  type RequestAlbum,
} from "@/lib/library-downloads";
import { Fonts, Radius } from "@/constants/theme";
import type { AlbumStatus } from "@/lib/types/search";
import { releaseYear } from "@/lib/date-time";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";
import { useDetailScroll } from "@/hooks/use-detail-scroll";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";

const ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  "searching",
  "downloading",
  "processing",
]);

type ReleaseRouteParams = {
  mbid: string;
  title?: string;
  artistName?: string;
  artistMbid?: string;
  artistId?: string;
  primaryType?: string;
  secondaryTypes?: string;
  releaseDate?: string;
  status?: string;
};

/**
 * The page for an album that is not in the library, reached as
 * `/release/[mbid]` from search results and from an artist's release groups.
 *
 * It replaces two bottom sheets that had grown into near-copies of each
 * other — the same Deezer-backed track read, the same preview player, the
 * same row, and two spellings of the same header. They differed only in
 * their action button, so this keeps the richer of the two: an artist-page
 * release group is simply the case with no library status yet.
 *
 * Its tracks play as previews, as one queue from any row, like an album's.
 */
export function ReleaseDetailScreen() {
  const colors = useColors();
  const coverSize = useHeroCoverSize();
  const params = useLocalSearchParams<ReleaseRouteParams>();

  const hasPermission = useHasPermission();
  const canAddAlbum = hasPermission("addAlbum");
  const canAddSongs = useCanAddSongs();
  const { canAddToPlaylist, ...addToPlaylist } = useAddToPlaylist();

  const mbid = params.mbid;
  const title = params.title ?? "";
  const artistName = params.artistName ?? "";
  const status = params.status || "missing";

  const editions = useAlbumEditions(mbid, { inLibrary: false });
  const pickedRelease = editions.previewRelease;
  const {
    tracks,
    isLoading: tracksLoading,
    isError: tracksFailed,
    refetch: refetchTracks,
  } = useEditionTracks(mbid, {
    release: pickedRelease,
    artistMbid: params.artistMbid || undefined,
  });

  const headings = useMemo(
    () =>
      discHeadings(
        (tracks ?? []).map((track) => ({
          disc: discOf(track),
          musicBrainzTitle: track.discTitle,
        })),
      ),
    [tracks],
  );

  // Songs of the album the Library already has a file for, such as one added
  // on its own, offer nothing to add.
  const { data: lookup, isPending: lookupPending } = useQuery({
    ...albumLookupQueryOptions(mbid),
    enabled: !!mbid,
  });
  const ownedTrackMbids = lookup?.[mbid]?.ownedTrackMbids;
  const requestAlbum = useMemo<RequestAlbum>(
    () => ({
      artistName,
      artistMbid: params.artistMbid || null,
      albumTitle: title,
      albumMbid: mbid,
      releaseDate: params.releaseDate ?? null,
    }),
    [artistName, params.artistMbid, title, mbid, params.releaseDate],
  );
  const owned = useMemo(() => new Set(ownedTrackMbids), [ownedTrackMbids]);
  // Adding the album downloads each song, so the rows show that too.
  const libraryRequests = useMemo(() => {
    // Held until the lookup answers, so an owned song never flashes one.
    if (lookupPending) return [];
    return (tracks ?? []).map((track): LibraryRequest | null =>
      owned.has(track.id)
        ? null
        : {
            request: editionTrackRequest(track, requestAlbum),
            albumMbid: mbid,
          },
    );
  }, [lookupPending, tracks, owned, requestAlbum, mbid]);

  // For the player and lock screen.
  const { url: artworkUrl } = useCoverArtUrl({ type: "album", mbid });
  const playContext = useMemo<PlayerAlbumContext>(
    () => ({
      albumTitle: title,
      artistName,
      coverPath: null,
      artworkUrl,
      albumMbid: mbid,
      artistMbid: params.artistMbid || null,
      artistId: params.artistId || null,
    }),
    [title, artistName, artworkUrl, mbid, params.artistMbid, params.artistId],
  );
  const offline = useIsOffline();
  const startQueue = useStartQueue();
  const currentTrack = useCurrentTrack();
  // Built at the tap: each URL carries the session token.
  const playAlbum = (options: StartQueueOptions) =>
    void startQueue(
      (tracks ?? []).flatMap(
        (track) => editionPreviewItem(track, playContext) ?? [],
      ),
      playContext,
      options,
    );
  /** The song already playing pauses or resumes instead. */
  const playFrom = (track: EditionTrack) => {
    const startId = editionPreviewId(track);
    if (isSongOf(currentTrack, startId)) void togglePlayback();
    else playAlbum({ startId });
  };

  const addAlbum = useAddAlbum({
    mbid,
    title,
    artistName,
    artistMbid: params.artistMbid,
    artistId: params.artistId,
    releaseMbid: pickedRelease,
  });

  const action = resolveAction({
    status,
    canAddAlbum,
    added: addAlbum.isAdded,
    isPending: addAlbum.isPending,
  });

  const onActionPress = () => {
    if (action.kind !== "add") return;
    addAlbum.add();
  };

  const openArtistPage = useOpenArtist();
  const openArtist = useCallback(
    () => openArtistPage({ mbid: params.artistMbid, name: artistName }),
    [openArtistPage, params.artistMbid, artistName],
  );

  const trackActions = useSheet();
  const { present: presentTrackActions, close: closeTrackActions } =
    trackActions;
  const [actionTrack, setActionTrack] = useState<{
    track: EditionTrack;
    libraryRequest: LibraryRequest | null;
  } | null>(null);
  const openTrackActions = useCallback(
    (track: EditionTrack, libraryRequest: LibraryRequest | null) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setActionTrack({ track, libraryRequest });
      presentTrackActions();
    },
    [presentTrackActions],
  );
  const closeThen = useCallback(
    (action: () => void) => () => closeTrackActions(action),
    [closeTrackActions],
  );

  // The standard edition can be a later pressing, so its date isn't the
  // album's.
  const year = releaseYear(
    pickedRelease ? editions.viewing?.date : params.releaseDate,
  );
  const secondaryTypes = (params.secondaryTypes || "")
    .split(",")
    .filter(Boolean);
  const primaryType = params.primaryType || "Album";
  const typeLabel =
    secondaryTypes.length > 0
      ? `${primaryType} · ${secondaryTypes.join(", ")}`
      : primaryType;
  const trackCount = tracks?.length ?? 0;
  const highestTrackNumber = Math.max(
    0,
    ...(tracks ?? []).map((track) => track.trackNumber),
  );

  const actionForeground = action.disabled
    ? colors.subtle
    : colors.buttonPrimaryText;

  const { scrollY, scrollProps } = useDetailScroll();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollHeaderTitle name={title} scrollY={scrollY} />
      <Animated.ScrollView {...scrollProps}>
        <View style={styles.heroTop}>
          <DetailHero
            name={title}
            artist={{
              name: artistName,
              onPress: params.artistMbid ? openArtist : undefined,
            }}
            artwork={
              <CoverArtImage
                type="album"
                mbid={mbid}
                size={coverSize}
                borderRadius={12}
              />
            }
          >
            <Text variant="caption" style={{ color: colors.subtle }}>
              {[
                year,
                typeLabel,
                trackCount
                  ? `${trackCount} track${trackCount === 1 ? "" : "s"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {editions.visible && editions.viewing ? (
              <EditionPicker
                editions={editions.editions}
                selectedId={editions.viewing.id}
                libraryId={editions.library}
                onSelect={editions.view}
                triggerColor={colors.text}
              />
            ) : null}
            {params.status ? (
              <AlbumSearchStatusBadge status={params.status as AlbumStatus} />
            ) : null}
          </DetailHero>
        </View>

        <PlayRow
          title={title}
          disabled={trackCount === 0}
          onPlay={() => playAlbum({ shuffled: false })}
          onShuffle={() => playAlbum({ shuffled: true })}
        />

        <View style={styles.actionWrap}>
          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              {
                backgroundColor: action.disabled
                  ? colors.separator
                  : colors.brand,
                opacity: pressed && !action.disabled ? 0.85 : 1,
              },
            ]}
            onPress={onActionPress}
            disabled={action.disabled}
          >
            {action.busy ? (
              <ActivityIndicator size={18} color={actionForeground} />
            ) : (
              <AppIcon name={action.icon} size={18} color={actionForeground} />
            )}
            <Text
              variant="body"
              style={[styles.actionLabel, { color: actionForeground }]}
            >
              {action.label}
            </Text>
          </Pressable>
          {action.kind === "add" &&
            !addAlbum.libraryArtistId &&
            !addAlbum.artistIdLoading &&
            !!params.artistMbid && (
              <Text
                variant="caption"
                style={[styles.callout, { color: colors.subtle }]}
              >
                This will also add {artistName} to your library.
              </Text>
            )}
        </View>

        {!tracksLoading && tracks && tracks.length > 0 ? (
          tracks.map((track, i) => {
            const libraryRequest = libraryRequests[i] ?? null;
            const hasActions =
              canAddToPlaylist || (canAddSongs && !!libraryRequest);
            return (
              <Fragment key={`${editionPreviewId(track)}-${i}`}>
                <DiscHeading title={headings[i]} first={i === 0} />
                <PreviewTrackRow
                  track={track}
                  highestNumber={highestTrackNumber}
                  albumArtist={artistName}
                  libraryRequest={libraryRequest}
                  owned={owned.has(track.id)}
                  showDuration
                  unavailable={offline}
                  onPress={playFrom}
                  onOpenActions={hasActions ? openTrackActions : undefined}
                />
              </Fragment>
            );
          })
        ) : (
          <ListStatus
            loading={tracksLoading}
            error={
              tracksFailed &&
              !tracks && {
                message: "Couldn't load this album's tracks",
                onRetry: () => void refetchTracks(),
              }
            }
            message="No tracks available"
          />
        )}
      </Animated.ScrollView>

      <AppSheet sheet={trackActions}>
        <View style={styles.sheet}>
          <Text variant="subtitle" numberOfLines={1} style={styles.sheetTitle}>
            {actionTrack?.track.title}
          </Text>
          {actionTrack?.libraryRequest ? (
            <AddToLibraryAction
              song={actionTrack.libraryRequest}
              closeThen={closeThen}
            />
          ) : null}
          {canAddToPlaylist ? (
            <Pressable
              onPress={() => {
                const track = actionTrack?.track;
                // The playlist sheet can only open once this one has gone.
                trackActions.close(() => {
                  if (!track) return;
                  addToPlaylist.open({
                    artistName,
                    trackName: track.title,
                    albumName: title,
                    artistMbid: params.artistMbid || null,
                  });
                });
              }}
              style={({ pressed }) => [
                styles.sheetRow,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <AppIcon name="addToPlaylist" size={20} color={colors.text} />
              <Text variant="body">Add to Playlist</Text>
            </Pressable>
          ) : null}
        </View>
      </AppSheet>

      <AddToPlaylistSheet
        selection={addToPlaylist.selection}
        onClose={addToPlaylist.close}
      />
    </View>
  );
}

type ActionState = {
  kind: "add" | "none";
  label: string;
  icon: IconKey;
  disabled: boolean;
  busy: boolean;
};

/**
 * What the one big button does. An artist-page release group arrives with no
 * status, which reads as "missing" — the addable case.
 */
function resolveAction({
  status,
  canAddAlbum,
  added,
  isPending,
}: {
  status: string;
  canAddAlbum: boolean;
  added: boolean;
  isPending: boolean;
}): ActionState {
  if (!canAddAlbum) {
    return {
      kind: "none",
      label: "No Access",
      icon: "locked",
      disabled: true,
      busy: false,
    };
  }
  if (isPending) {
    return {
      kind: "none",
      label: "Working…",
      icon: "inProgress",
      disabled: true,
      busy: true,
    };
  }
  // The page stays open after an add, so the button has to report the result
  // itself — the sheet it replaced could just close.
  if (added) {
    return {
      kind: "none",
      label: "Added",
      icon: "check",
      disabled: true,
      busy: false,
    };
  }
  if (ACTIVE_STATUSES.has(status)) {
    return {
      kind: "none",
      label: "Searching…",
      icon: "inProgress",
      disabled: true,
      busy: true,
    };
  }
  if (status === "available") {
    return {
      kind: "none",
      label: "In Library",
      icon: "check",
      disabled: true,
      busy: false,
    };
  }
  return {
    kind: "add",
    label: "Add Album",
    icon: "addToLibrary",
    disabled: false,
    busy: false,
  };
}

const styles = StyleSheet.create({
  heroTop: {
    paddingTop: 24,
  },
  actionWrap: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    gap: 8,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    borderRadius: Radius.round,
  },
  actionLabel: {
    ...Fonts.semiBold,
  },
  callout: {
    textAlign: "center",
  },
  sheet: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 4,
  },
  sheetTitle: {
    paddingBottom: 8,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
});
