import React, {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import * as Haptics from "expo-haptics";

import { ScrollHeaderTitle } from "@/components/artist/ArtistDetailLayout";
import {
  AddToPlaylistSheet,
  useAddToPlaylist,
} from "@/components/flow/AddToPlaylistSheet";
import { AlbumSearchStatusBadge } from "@/components/search/AlbumSearchStatusBadge";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import {
  AddToLibraryAction,
  AddToLibraryButton,
  type LibraryRequest,
} from "./AddToLibraryButton";
import { CoverArtImage } from "./CoverArtImage";
import { AlbumTrackRow } from "./AlbumTrackRow";
import { DiscHeading } from "./DiscHeading";
import { EditionPicker } from "./EditionPicker";
import { EmptyState } from "./EmptyState";
import { useAddAlbum } from "@/hooks/library/use-add-album";
import { useCanAddSongs } from "@/hooks/library/use-add-track-to-library";
import { useAudioPreview } from "@/hooks/library/use-audio-preview";
import { useCoverArtUrl } from "@/hooks/library/use-cover-art-url";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useAlbumEditions } from "@/hooks/library/use-album-editions";
import {
  useEditionTracks,
  type EditionTrack,
} from "@/hooks/library/use-edition-tracks";
import { albumLookupQueryOptions } from "@/hooks/search/use-library-album-lookup";
import { discHeadings, discOf } from "@/lib/album-discs";
import { editionTrackArtist } from "@/lib/editions";
import {
  editionTrackRequest,
  type RequestAlbum,
} from "@/lib/library-downloads";
import { Fonts } from "@/constants/theme";
import { IS_IOS } from "@/constants/platform";
import type { AlbumStatus } from "@/lib/types/search";
import { releaseYear } from "@/lib/date-time";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";
import { usePageScroll } from "@/hooks/use-page-scroll";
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

function formatDuration(ms: number | null) {
  if (!ms) return null;
  const totalSeconds = Math.round(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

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
 * Its tracks are preview clips, not library files. There is nothing to
 * queue, so the row offers a clip to audition, the song to add to the
 * Library, and a playlist to save it to, and nothing that implies real
 * playback.
 */
export function ReleaseDetailScreen() {
  const colors = useColors();
  const coverSize = useHeroCoverSize();
  const insets = useSafeAreaInsets();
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
  // Adding the album downloads each song, so the rows show that too.
  const libraryRequests = useMemo(() => {
    // Held until the lookup answers, so an owned song never flashes one.
    if (lookupPending) return [];
    const owned = new Set(ownedTrackMbids);
    return (tracks ?? []).map((track): LibraryRequest | null =>
      owned.has(track.id)
        ? null
        : {
            request: editionTrackRequest(track, requestAlbum),
            albumMbid: mbid,
          },
    );
  }, [lookupPending, tracks, ownedTrackMbids, requestAlbum, mbid]);

  const {
    playingId,
    loadingId,
    progress,
    toggle: toggleAudio,
    stop: stopPreview,
  } = useAudioPreview();

  // Leaving the page must not leave a clip playing behind it.
  useEffect(() => () => stopPreview(), [stopPreview]);

  // For the player and lock screen while a clip plays.
  const { url: artworkUrl } = useCoverArtUrl({ type: "album", mbid });

  const togglePreview = useCallback(
    (track: EditionTrack) => {
      if (!track.preview_url) return;
      toggleAudio(trackKey(track), track.preview_url, {
        title: track.title,
        artist: editionTrackArtist(track, artistName),
        album: title,
        artwork: artworkUrl,
      });
    },
    [toggleAudio, artistName, title, artworkUrl],
  );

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

  const actionForeground = action.disabled
    ? colors.subtle
    : colors.buttonPrimaryText;

  const { scrollY, scrollHandler } = usePageScroll();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollHeaderTitle name={title} scrollY={scrollY} />
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          // The automatic inset already clears the iOS tab bar.
          paddingBottom: (IS_IOS ? 0 : insets.bottom) + 16,
        }}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        <View style={styles.hero}>
          <CoverArtImage
            type="album"
            mbid={mbid}
            size={coverSize}
            borderRadius={12}
          />
          <Text variant="title" style={styles.albumName}>
            {title}
          </Text>
          <Pressable
            onPress={openArtist}
            disabled={!params.artistMbid}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text
              variant="body"
              style={[
                styles.artistName,
                { color: params.artistMbid ? colors.brand : colors.subtle },
              ]}
            >
              {artistName}
            </Text>
          </Pressable>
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
              onSelect={(id) => {
                stopPreview();
                editions.view(id);
              }}
              triggerColor={colors.text}
            />
          ) : null}
          {params.status ? (
            <AlbumSearchStatusBadge status={params.status as AlbumStatus} />
          ) : null}
        </View>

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

        {tracksLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.brand} />
        ) : tracksFailed && !tracks ? (
          <EmptyState
            icon="offline"
            message="Couldn't load this album's tracks"
            actionLabel="Try Again"
            onAction={() => void refetchTracks()}
          />
        ) : tracks && tracks.length > 0 ? (
          tracks.map((track, i) => {
            const key = trackKey(track);
            const isPlaying = playingId === key;
            const libraryRequest = libraryRequests[i] ?? null;
            const hasActions =
              canAddToPlaylist || (canAddSongs && !!libraryRequest);
            return (
              <Fragment key={`${key}-${i}`}>
                <DiscHeading title={headings[i]} first={i === 0} />
                <PreviewTrackRow
                  track={track}
                  hasPreview={!!track.preview_url}
                  isPlaying={isPlaying}
                  isLoading={loadingId === key}
                  progress={isPlaying ? progress : 0}
                  libraryRequest={libraryRequest}
                  onToggle={() => togglePreview(track)}
                  onMenuPress={
                    hasActions
                      ? () => openTrackActions(track, libraryRequest)
                      : undefined
                  }
                />
              </Fragment>
            );
          })
        ) : (
          <Text variant="caption" style={styles.emptyText}>
            No tracks available
          </Text>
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

function trackKey(track: EditionTrack) {
  return track.id || `${track.discNumber}-${track.trackNumber}`;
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

const PreviewTrackRow = React.memo(function PreviewTrackRow({
  track,
  hasPreview,
  isPlaying,
  isLoading,
  progress,
  libraryRequest,
  onToggle,
  onMenuPress,
}: {
  track: EditionTrack;
  hasPreview: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  progress: number;
  /** Null for a song the Library already has. */
  libraryRequest: LibraryRequest | null;
  onToggle: () => void;
  onMenuPress?: () => void;
}) {
  const colors = useColors();
  const duration = formatDuration(track.length);

  return (
    <AlbumTrackRow
      leading={
        hasPreview ? (
          <Pressable
            onPress={onToggle}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${isPlaying ? "Pause" : "Preview"} ${track.title}`}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: isPlaying ? colors.brand : colors.separator,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={colors.text} />
            ) : (
              <AppIcon
                name={isPlaying ? "pause" : "play"}
                size={12}
                color={isPlaying ? colors.buttonPrimaryText : colors.text}
                style={isPlaying ? undefined : styles.playIcon}
              />
            )}
          </Pressable>
        ) : (
          <View style={styles.playButtonPlaceholder} />
        )
      }
      title={track.title}
      popular={track.popular}
      active={isPlaying}
      titleStyle={styles.trackTitle}
      below={
        isPlaying ? (
          <View
            style={[styles.progressBar, { backgroundColor: colors.separator }]}
          >
            <View
              style={[
                styles.progressFill,
                { width: `${progress * 100}%`, backgroundColor: colors.brand },
              ]}
            />
          </View>
        ) : null
      }
      trailing={
        <>
          {libraryRequest ? (
            <AddToLibraryButton song={libraryRequest} title={track.title} />
          ) : null}
          {duration ? (
            <Text variant="caption" style={{ color: colors.subtle }}>
              {duration}
            </Text>
          ) : null}
        </>
      }
      onMenuPress={onMenuPress}
    />
  );
});

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    paddingTop: 24,
    paddingHorizontal: 24,
    gap: 8,
  },
  albumName: {
    textAlign: "center",
    marginTop: 8,
  },
  artistName: {
    textAlign: "center",
    ...Fonts.medium,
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
    borderRadius: 22,
  },
  actionLabel: {
    ...Fonts.semiBold,
  },
  callout: {
    textAlign: "center",
  },
  playButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  playButtonPlaceholder: {
    width: 26,
  },
  playIcon: {
    marginLeft: 1,
  },
  trackTitle: {
    ...Fonts.medium,
  },
  progressBar: {
    height: 2,
    borderRadius: 1,
    marginTop: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 1,
  },
  loader: {
    paddingVertical: 32,
  },
  emptyText: {
    textAlign: "center",
    paddingVertical: 32,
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
