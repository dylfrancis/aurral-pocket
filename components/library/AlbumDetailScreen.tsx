import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { ScrollHeaderTitle } from "@/components/detail/ScrollHeaderTitle";
import { DetailHero } from "@/components/detail/DetailHero";
import { ListStatus } from "@/components/detail/ListStatus";
import { pluginMenuSection } from "@/components/plugins/PluginMenuActions";
import {
  ARTWORK_SHADOW,
  usePlayerColors,
} from "@/components/player/player-colors";
import { IconButton } from "@/components/ui/IconButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { Text } from "@/components/ui/Text";
import { useSheet } from "@/components/ui/AppSheet";
import { SaveStatusChip } from "@/components/offline/SaveStatusChip";
import { AlbumDownloadSheet } from "./AlbumDownloadSheet";
import { AlbumSectionHeading } from "./AlbumGroupHeading";
import { AlbumStatusBadge } from "./AlbumStatusBadge";
import { AlbumViewTabs } from "./AlbumViewTabs";
import { CoverArtImage } from "./CoverArtImage";
import { DiscHeading } from "./DiscHeading";
import type { LibraryRequest } from "./AddToLibraryButton";
import { PreviewTrackRow } from "./PreviewTrackRow";
import { NumberWidthProbe } from "./TrackIndexSlot";
import { TrackActionsSheet, useTrackActions } from "./TrackActionsSheet";
import { TrackRow } from "./TrackRow";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  invalidateEditionReads,
  useAlbumEditions,
} from "@/hooks/library/use-album-editions";
import {
  invalidateArtistAlbums,
  useDeleteAlbum,
  useResearchAlbum,
} from "@/hooks/library/use-album-actions";
import {
  ALBUM_DOWNLOAD_POLL_MS,
  useAlbumDownload,
} from "@/hooks/library/use-album-download";
import {
  type EditionTrack,
  useEditionTracks,
  useReleaseGroupTracks,
} from "@/hooks/library/use-edition-tracks";
import { useCoverArtUrl } from "@/hooks/library/use-cover-art-url";
import { useAlbumDownloadStatus } from "@/hooks/library/use-download-statuses";
import { useLibraryAlbum } from "@/hooks/library/use-library-albums";
import { useToggleFavorite } from "@/hooks/library/use-library-favorites";
import { useLibraryTracks } from "@/hooks/library/use-library-tracks";
import { useSaveOffline } from "@/hooks/offline/use-save-offline";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useDetailScroll } from "@/hooks/use-detail-scroll";
import { useCoverTint } from "@/hooks/player/use-cover-color";
import { useAlbumGroups } from "@/hooks/plugins/use-album-groups";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import {
  useStartQueue,
  type StartQueueOptions,
} from "@/hooks/player/use-start-queue";
import { useStartRadio } from "@/hooks/player/use-start-radio";
import { discHeadings, discOf, discTitles } from "@/lib/album-discs";
import {
  groupAlbumRows,
  numberLines,
  type AlbumRowOverride,
  type GroupedAlbumRow,
} from "@/lib/album-groups";
import { songPlaceKey, type SongPlaces } from "@/lib/album-download";
import { formatAlbumTrackCount } from "@/lib/album-status";
import { notifyError } from "@/lib/feedback";
import { formatBytes } from "@/lib/offline/format";
import { usePlaybackSettings } from "@/lib/player/playback-settings";
import { estimatedSaveBytes } from "@/lib/player/transcoding";
import { useIsOffline } from "@/lib/offline/network";
import { canPlayNow, saveAlbum } from "@/lib/offline/saved-library";
import { setAlbumEdition } from "@/lib/api/library";
import { formatTrackCount } from "@/lib/discover/format";
import {
  editionLabel,
  editionPreviewId,
  editionPreviewItem,
  editionRows,
  editionSubtitle,
  libraryAlbumRows,
  type AlbumRow,
} from "@/lib/editions";
import {
  editionTrackRequest,
  libraryTrackRequest,
  type RequestAlbum,
} from "@/lib/library-downloads";
import { managedAlbumId } from "@/lib/library-read";
import { invalidateLibraryLists } from "@/hooks/library/library-lists";
import { useColors } from "@/hooks/use-colors";
import { libraryKeys } from "@/lib/query-keys";
import { togglePlayback, useCurrentTrack } from "@/lib/player/player";
import {
  isSongOf,
  libraryTrackItem,
  type PlayerAlbumContext,
} from "@/lib/player/track-item";
import { Fonts, Radius } from "@/constants/theme";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { nativeIcon } from "@/constants/icons";
import { checkableMenuItem } from "@/components/ui/MenuOptions";
import type {
  DownloadStatusEntry,
  DownloadStatusValue,
  Track,
} from "@/lib/types/library";
import { releaseYear } from "@/lib/date-time";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";
import { useSidePadding } from "@/hooks/use-side-insets";

const COVER_RADIUS = 12;

type AlbumRouteParams = {
  ref: string;
  downloadStatus?: string;
  albumMbid?: string;
  libraryAlbumId?: string;
  title?: string;
  artistName?: string;
  artistMbid?: string;
  artistId?: string;
  coverUrl?: string;
};

/**
 * The album page, reached as `/album/[ref]` from every tab that can show a
 * library album.
 *
 * It loads its own data rather than taking an album prop. The groups that
 * route here arrive from different lists — an artist's albums, a
 * whole-library grid, a genre, a favorites row — and threading an Album
 * through all of them is what kept this a bottom sheet.
 *
 * The route params carry enough to paint the header on the first frame. The
 * canonical read then supplies fresh statistics for the badge and for the
 * re-search condition. When the reference is not a canonical id that read is
 * null and the page still works from the params alone.
 */
export function AlbumDetailScreen() {
  const colors = useColors();
  const heroColors = usePlayerColors();
  // The tint runs under the side rail; the cover, text and rows stay beside it.
  const sidePadding = useSidePadding();
  const coverSize = useHeroCoverSize();
  const router = useRouter();
  const queryClient = useQueryClient();
  const hasPermission = useHasPermission();
  const params = useLocalSearchParams<AlbumRouteParams>();
  const saveQuality = usePlaybackSettings().transcoding.offline;

  const { data: album, isPending: albumLoading } = useLibraryAlbum(params.ref);
  const {
    data: tracks,
    isLoading: tracksLoading,
    isError: tracksFailed,
    refetch: refetchTracks,
  } = useLibraryTracks(params.ref);
  const isFocused = useIsFocused();
  const managedId = album ? managedAlbumId(album) : undefined;
  // The live query wins once it has an answer; until then the status the
  // calling row already showed stands, so the two never contradict.
  const liveEntry = useAlbumDownloadStatus(
    album,
    isFocused ? ALBUM_DOWNLOAD_POLL_MS : undefined,
  );
  const routeStatus = params.downloadStatus as DownloadStatusValue | undefined;
  const downloadEntry = useMemo<DownloadStatusEntry | undefined>(
    () => liveEntry ?? (routeStatus ? { status: routeStatus } : undefined),
    [liveEntry, routeStatus],
  );
  const downloadStatus = downloadEntry?.status;

  const albumMbid = params.albumMbid || album?.mbid || "";
  // The live record wins over the row that opened the page, which may carry
  // a cover version from before the artwork changed.
  const coverUrl = album?.coverUrl || params.coverUrl;
  const title = album?.albumName || params.title || "";
  const artistName = params.artistName || album?.artistName || "";
  const artistMbid = params.artistMbid || album?.artistMbid || "";

  // For the player, when the server has no cover to give it.
  const { url: artworkUrl } = useCoverArtUrl({
    type: "album",
    mbid: albumMbid || undefined,
  });
  // The same two sources the hero cover loads from, in its order.
  const tint = useCoverTint({ coverPath: coverUrl, artwork: artworkUrl });

  const playContext = useMemo<PlayerAlbumContext>(
    () => ({
      albumTitle: title,
      artistName,
      coverPath: coverUrl || null,
      artworkUrl,
      albumMbid: albumMbid || null,
      artistMbid: params.artistMbid || null,
      artistId: params.artistId || album?.artistId || null,
      albumRef: params.ref,
    }),
    [
      title,
      artistName,
      coverUrl,
      artworkUrl,
      albumMbid,
      params.artistMbid,
      params.artistId,
      album?.artistId,
      params.ref,
    ],
  );

  const startQueue = useStartQueue();
  const currentTrack = useCurrentTrack();
  const { playItemsNext, addItemsToQueue, queueSong } = useQueueActions();
  useBackSwipeStrip();
  const startRadio = useStartRadio();
  const pluginActions = usePluginActions(
    "album",
    album ? { albumId: album.id } : null,
  );

  const trackActions = useTrackActions({ showAlbum: false });
  const { openItem: openTrackItem } = trackActions;
  // What a song request names the album by. Aurral finds the track in the
  // Library album by its release group.
  const requestAlbum = useMemo<RequestAlbum>(
    () => ({
      artistName,
      artistMbid: artistMbid || null,
      albumTitle: title,
      albumMbid: albumMbid || null,
      releaseDate: album?.releaseDate ?? null,
    }),
    [artistName, artistMbid, title, albumMbid, album?.releaseDate],
  );
  const previewItem = useCallback(
    (track: EditionTrack) =>
      editionPreviewItem(track, {
        ...playContext,
        artistMbid: artistMbid || null,
      }),
    [playContext, artistMbid],
  );
  const openPreviewActions = useCallback(
    (track: EditionTrack, libraryRequest: LibraryRequest | null) =>
      openTrackItem(previewItem(track), playContext, {
        title: track.title,
        libraryRequest: libraryRequest ?? undefined,
        // Under the album's artist, as the Library's own rows send.
        playlistTrack: artistName
          ? {
              artistName,
              trackName: track.title,
              albumName: title,
              artistMbid: artistMbid || null,
            }
          : undefined,
      }),
    [openTrackItem, previewItem, playContext, artistName, title, artistMbid],
  );
  const queuePreview = useCallback(
    (track: EditionTrack, place: QueuePlace) => {
      const item = previewItem(track);
      if (item) void queueSong({ item, album: playContext }, place);
    },
    [previewItem, queueSong, playContext],
  );
  const toggleFavorite = useToggleFavorite();
  // Shows the tap at once. A refused toggle falls back to the album's own flag.
  const isFavorite = toggleFavorite.isPending
    ? toggleFavorite.variables.starred
    : album?.userFavorite === true;
  const handleToggleFavorite = () => {
    if (!album?.identityKey || toggleFavorite.isPending) return;
    toggleFavorite.mutate({
      kind: "album",
      key: album.identityKey,
      starred: !isFavorite,
    });
  };

  const year = releaseYear(album?.releaseDate);
  const albumArtist = {
    id: params.artistId || album?.artistId,
    mbid: artistMbid || undefined,
    name: artistName,
  };
  const research = useResearchAlbum({
    albumRef: params.ref,
    album,
    artist: albumArtist,
    downloadStatus,
  });
  const invalidateArtistAlbumList = () =>
    invalidateArtistAlbums(queryClient, albumArtist);

  // The album leaves the Library with its last song. Judged by the list read
  // after the delete, and only while this page shows, so no other page pops.
  const [songDeleted, setSongDeleted] = useState(false);
  useEffect(() => {
    if (songDeleted && isFocused && tracks?.length === 0) router.back();
  }, [songDeleted, isFocused, tracks, router]);

  const deleteAlbum = useDeleteAlbum({
    album,
    title,
    artist: albumArtist,
    // The album this page is about is gone, so the page cannot stay.
    onDeleted: () => router.back(),
  });

  const handleLastFm = useCallback(() => {
    if (!artistName || !title) return;
    void Linking.openURL(
      `https://www.last.fm/music/${encodeURIComponent(artistName)}/${encodeURIComponent(title)}`,
    );
  }, [artistName, title]);

  const openArtistPage = useOpenArtist();
  // An artist with no MBID opens by its Library id.
  const artistRef = artistMbid || params.artistId || album?.artistId || "";
  const openArtist = useCallback(
    () => openArtistPage({ mbid: artistRef, name: artistName }),
    [openArtistPage, artistRef, artistName],
  );

  const { scrollY, scrollProps } = useDetailScroll();

  // The Library can number a track by another edition, so tracks take their
  // places, and discs their names, from the Library's own edition. The server
  // picks it when no release is asked for.
  const libraryEdition = useReleaseGroupTracks(albumMbid || undefined);
  const libraryEditionTracks = libraryEdition.data;
  // The list waits for the places, so it doesn't reorder under a tap. A read
  // that fails doesn't hold it up through its retries.
  const placesPending =
    libraryEdition.isLoading && libraryEdition.failureCount === 0;
  const placedRows = useMemo(
    () =>
      tracks && !placesPending
        ? libraryAlbumRows(tracks, libraryEditionTracks ?? [])
        : undefined,
    [tracks, placesPending, libraryEditionTracks],
  );
  const placedTracks = useMemo(
    () => placedRows?.flatMap((row) => (row.track ? [row.track] : [])),
    [placedRows],
  );
  // These name the clips, which only a track with no file can play.
  const hasMissingRows = !!placedRows?.some((row) => row.missing);
  const { tracks: libraryEditionClips } = useEditionTracks(
    albumMbid || undefined,
    { artistMbid: artistMbid || undefined, enabled: hasMissingRows },
  );
  const clipTrackByRecording = useMemo(
    () =>
      new Map((libraryEditionClips ?? []).map((track) => [track.id, track])),
    [libraryEditionClips],
  );
  // The album's popular recordings, which every copy of them shares.
  const popularRecordings = useMemo(
    () =>
      new Set(
        (libraryEditionTracks ?? []).flatMap((track) =>
          track.popular ? [track.id] : [],
        ),
      ),
    [libraryEditionTracks],
  );

  // Re-renders the rows' unavailable state as the connection comes and goes.
  const offline = useIsOffline();
  const saveOffline = useSaveOffline({
    kind: "album",
    id: params.ref,
    title,
    save:
      placedTracks && placedTracks.some((track) => track.streamPath)
        ? () =>
            saveAlbum({
              ref: params.ref,
              route: {
                title,
                artistName,
                artistMbid,
                albumMbid,
                coverUrl: coverUrl ?? "",
                libraryAlbumId: params.libraryAlbumId ?? "",
                artistId: params.artistId || album?.artistId || "",
              },
              tracks: placedTracks,
              album: album ?? undefined,
            })
        : null,
  });
  // A saved album still lists and plays its tracks with no connection.
  const savedItem = saveOffline.status?.item;
  const savedTracks = savedItem?.kind === "album" ? savedItem.tracks : null;
  const albumTracks = useMemo(
    () => placedTracks ?? savedTracks ?? [],
    [placedTracks, savedTracks],
  );
  const albumRows = useMemo<AlbumRow[]>(
    () =>
      placedRows ??
      (savedTracks ?? []).map((track) => ({ key: track.id, track })),
    [placedRows, savedTracks],
  );
  const songPlaces = useMemo<SongPlaces>(
    () =>
      new Map(
        albumRows.map((row) => {
          const song = row.track ?? row.missing;
          return [
            songPlaceKey(row.track?.trackName ?? song.title),
            { disc: discOf(song), number: song.trackNumber },
          ];
        }),
      ),
    [albumRows],
  );
  const { download, songsStatus } = useAlbumDownload(
    album,
    downloadEntry,
    songPlaces,
  );
  const downloadSheet = useSheet();
  const showTracksLoading = (tracksLoading || placesPending) && !savedTracks;
  // A copy saved offline still lists, so only an album with none says so.
  const tracksUnavailable = tracksFailed && !tracks && !savedTracks;
  // Before saving, what the files would take at the Offline Saves quality.
  const albumBytes = albumTracks
    .filter((track) => track.streamPath)
    .reduce((sum, track) => sum + estimatedSaveBytes(track, saveQuality), 0);
  const unfinishedSave =
    saveOffline.status && saveOffline.status.state !== "saved"
      ? saveOffline.status
      : null;
  // Aurral drops a deleted song from the album's count, so the rows the page
  // lists count too, as on the web: a delete reads 11/12, not 11/11.
  const shownTrackCount = Math.max(
    albumRows.length,
    album?.statistics.trackCount ?? 0,
  );
  const fileCount = Math.max(
    albumTracks.filter((track) => track.streamPath).length,
    album?.statistics.trackFileCount ?? 0,
  );
  const complete = shownTrackCount > 0 && fileCount >= shownTrackCount;

  const editions = useAlbumEditions(albumMbid || undefined, {
    inLibrary: true,
  });
  const previewRelease = editions.previewRelease;
  const {
    tracks: editionTracks,
    isLoading: editionTracksLoading,
    isError: editionTracksFailed,
  } = useEditionTracks(albumMbid || undefined, {
    release: previewRelease,
    artistMbid: artistMbid || undefined,
    enabled: !!previewRelease,
  });
  const preview = useMemo(
    () =>
      previewRelease && editionTracks
        ? editionRows(editionTracks, albumTracks)
        : null,
    [previewRelease, editionTracks, albumTracks],
  );
  const tracksPending =
    showTracksLoading || (!!previewRelease && editionTracksLoading);
  const editionTracksUnavailable = !!previewRelease && editionTracksFailed;
  const listsTracks =
    !tracksPending &&
    !tracksUnavailable &&
    !editionTracksUnavailable &&
    (!!preview || albumRows.length > 0);
  // Every row's number slot is as wide as this number, so the titles line up.
  const highestTrackNumber = useMemo(() => {
    const numbers = preview
      ? [
          ...preview.rows.map((row) => row.editionTrack.trackNumber),
          ...preview.extras.map((track) => track.trackNumber),
        ]
      : albumRows.map((row) => (row.track ?? row.missing).trackNumber);
    return numbers.reduce((highest, number) => Math.max(highest, number), 0);
  }, [preview, albumRows]);
  const previewHeadings = useMemo(
    () =>
      discHeadings(
        (preview?.rows ?? []).map((row) => ({
          disc: discOf(row.editionTrack),
          tagTitle: row.libraryTrack?.discTitle,
          musicBrainzTitle: row.editionTrack.discTitle,
        })),
      ),
    [preview],
  );

  const albumHeadings = useMemo(() => {
    const musicBrainzTitles = discTitles(
      (libraryEditionTracks ?? []).map((track) => ({
        disc: discOf(track),
        title: track.discTitle,
      })),
    );
    return discHeadings(
      albumRows.map((row) => {
        const disc = discOf(row.track ?? row.missing);
        return {
          disc,
          tagTitle: row.track?.discTitle,
          musicBrainzTitle: musicBrainzTitles.get(disc),
        };
      }),
    );
  }, [albumRows, libraryEditionTracks]);

  // A plugin can group the Library's list under headings, as on the web.
  const albumTrackIds = useMemo(
    () => albumRows.flatMap((row) => (row.track ? [row.track.id] : [])),
    [albumRows],
  );
  const albumGroups = useAlbumGroups(album?.id, albumTrackIds, {
    previewing: !!previewRelease,
  });
  const shownRows = useMemo<GroupedAlbumRow<AlbumRow>[]>(
    () =>
      albumGroups.groups.length > 0
        ? groupAlbumRows(
            albumRows,
            albumHeadings,
            albumGroups.groups,
            (row) => row.track?.id ?? null,
            (row) => row.track?.durationMs ?? 0,
          )
        : albumRows.map((row, index) => ({
            row,
            section: { kind: "disc", title: albumHeadings[index] },
            override: {},
          })),
    [albumRows, albumHeadings, albumGroups.groups],
  );
  // A group can number its tracks with text, such as "II" or "XIII–XV". A
  // range wraps after its dash, and the slot is as wide as the widest line,
  // measured by the probe below the list. Digits alone keep sizing by the
  // highest number.
  const textNumbers = useMemo(() => {
    const numbers = shownRows.flatMap(({ override }) =>
      override.number === undefined ? [] : [override.number],
    );
    if (numbers.every((number) => /^\d*$/.test(number))) return undefined;
    return [
      ...new Set([...numbers, String(highestTrackNumber)].flatMap(numberLines)),
    ];
  }, [shownRows, highestTrackNumber]);
  const [measuredNumberWidth, setMeasuredNumberWidth] = useState<number>();
  const numberWidth = textNumbers ? measuredNumberWidth : undefined;

  // Play follows the list as shown, so nothing plays until the edition's list
  // is in.
  const listRows = useMemo<AlbumRow[]>(() => {
    if (!previewRelease) return albumRows;
    if (!preview) return [];
    return [
      ...preview.rows.map(({ key, editionTrack, libraryTrack }): AlbumRow =>
        libraryTrack?.streamPath
          ? { key, track: libraryTrack }
          : { key, missing: editionTrack },
      ),
      ...preview.extras.map((track) => ({ key: track.id, track })),
    ];
  }, [previewRelease, preview, albumRows]);
  // Built at the tap: each URL carries the session token.
  const listItems = () =>
    listRows.flatMap(
      ({ track, missing }) =>
        (track
          ? libraryTrackItem(track, playContext)
          : previewItem(clipTrackByRecording.get(missing.id) ?? missing)) ?? [],
    );
  const playList = (options: StartQueueOptions) =>
    void startQueue(listItems(), playContext, options);
  /** A preview that's already playing pauses or resumes instead. */
  const playPreview = (startId: string) =>
    isSongOf(currentTrack, startId)
      ? void togglePlayback()
      : playList({ startId });

  const canSwitchEdition = !!album && hasPermission("editAlbumMetadata");
  const switchEdition = useMutation({
    mutationFn: async (releaseMbid: string) => {
      if (album) await setAlbumEdition(album.id, releaseMbid);
    },
    onSuccess: async (_data, releaseMbid) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Awaited, so the preview ends on the new edition's tracks, not the old
      // ones.
      await Promise.all([
        invalidateEditionReads(queryClient, albumMbid),
        queryClient.invalidateQueries({
          queryKey: libraryKeys.tracks(params.ref),
        }),
        queryClient.invalidateQueries({
          queryKey: libraryKeys.album(params.ref),
        }),
      ]);
      // An edition picked while the switch was saving stays picked.
      editions.view((picked) => (picked === releaseMbid ? null : picked));
      invalidateArtistAlbumList();
      invalidateLibraryLists(queryClient);
    },
    onError: (error) => notifyError("Couldn't change the edition", error),
  });

  /**
   * A Library track's row. `number` and `popular` come from a previewed
   * edition, which flags its own popular tracks, and `override` from a
   * plugin's album groups, which change only how the list shows the track.
   */
  const renderTrack = (
    track: Track,
    number?: number,
    popular = !!track.mbid && popularRecordings.has(track.mbid),
    override: AlbumRowOverride = {},
  ) => {
    // A track the Library lists without a file can be asked for again.
    const libraryRequest = track.hasFile
      ? undefined
      : { request: libraryTrackRequest(track, requestAlbum) };
    const openActions = () =>
      trackActions.open(track, playContext, { libraryRequest });
    return (
      <TrackRow
        key={track.id}
        track={number === undefined ? track : { ...track, trackNumber: number }}
        highestNumber={highestTrackNumber}
        display={{
          title: override.title,
          number: override.number,
          numberWidth,
        }}
        // A track with no credit of its own is the album artist's.
        artist={override.artist ?? (track.artistName || artistName)}
        popular={popular}
        unavailable={!canPlayNow(track.id)}
        // A saved album's toolbar already says its tracks are on the phone.
        markSaved={saveOffline.status?.state !== "saved"}
        libraryRequest={libraryRequest}
        onPress={() =>
          track.streamPath
            ? playList({ startId: track.id })
            : playPreview(track.id)
        }
        onLongPress={openActions}
        onMenuPress={openActions}
        onQueue={(place) => {
          const item = libraryTrackItem(track, playContext);
          if (item) void queueSong({ item, album: playContext }, place);
        }}
      />
    );
  };

  /** The row of a track the Library has no file for. */
  const renderPreview = (
    track: EditionTrack,
    libraryTrack: Track | null = null,
  ) => (
    <PreviewTrackRow
      track={track}
      highestNumber={highestTrackNumber}
      numberWidth={preview ? undefined : numberWidth}
      albumArtist={artistName}
      // A track the Library lists is monitored in its album, not fetched alone.
      libraryRequest={{
        request: libraryTrack
          ? libraryTrackRequest(libraryTrack, requestAlbum)
          : editionTrackRequest(track, requestAlbum),
      }}
      unavailable={offline}
      onPress={() => playPreview(editionPreviewId(track))}
      onOpenActions={openPreviewActions}
      onQueue={queuePreview}
    />
  );

  // As on the web, only a Library album shows how many have files, in amber
  // while songs are missing.
  const trackCountText = formatAlbumTrackCount(
    shownTrackCount,
    album ? fileCount : undefined,
  );
  const heroMeta: ReactNode[] = (
    previewRelease && editions.viewing
      ? [
          releaseYear(editions.viewing.date),
          formatTrackCount(editions.viewing.trackCount),
        ]
      : [
          year,
          shownTrackCount > 0 && album && !complete ? (
            <Text
              key="tracks"
              variant="caption"
              style={{ color: heroColors.warning }}
            >
              {trackCountText}
            </Text>
          ) : shownTrackCount > 0 ? (
            trackCountText
          ) : null,
          albumBytes > 0 ? formatBytes(albumBytes) : null,
        ]
  ).filter(Boolean);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollHeaderTitle name={title} scrollY={scrollY} />
      {IS_ANDROID && (
        // The opaque header carries the tint, so it meets the hero's without
        // a seam. iOS draws the hero's own tint under its header.
        <Stack.Screen options={{ headerStyle: { backgroundColor: tint } }} />
      )}
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={saveOffline.icon}
          accessibilityLabel={saveOffline.label}
          disabled={saveOffline.disabled}
          onPress={saveOffline.onPress}
        >
          {saveOffline.label}
        </Stack.Toolbar.Button>
        <Stack.Toolbar.Menu
          icon={nativeIcon("more")}
          accessibilityLabel="More actions"
        >
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("playNext")}
            onPress={() => void playItemsNext(listItems(), playContext)}
          >
            Play Next
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("addToQueue")}
            onPress={() => void addItemsToQueue(listItems(), playContext)}
          >
            Add to Queue
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("startRadio")}
            // Seeded by the Library album, so it waits for the record.
            hidden={!album}
            onPress={() => {
              if (!album) return;
              void startRadio({ seed: { albumIds: [album.id] }, label: title });
            }}
          >
            Start Radio
          </Stack.Toolbar.MenuAction>
          {editions.visible && editions.viewing ? (
            // Picking only previews an edition. The note under the hero
            // carries Use This Edition, which is what switches it.
            <Stack.Toolbar.Menu icon={nativeIcon("album")} title="Edition">
              {editions.editions.map((edition) => {
                const detail = editionSubtitle(edition, editions.library);
                return (
                  <Stack.Toolbar.MenuAction
                    key={edition.id}
                    {...checkableMenuItem(edition.id === editions.viewing?.id)}
                    // Android menus drop subtitles, and names repeat, so the
                    // year and length go in the title there.
                    subtitle={IS_IOS ? detail : undefined}
                    onPress={() => editions.view(edition.id)}
                  >
                    {IS_IOS ? edition.name : `${edition.name} · ${detail}`}
                  </Stack.Toolbar.MenuAction>
                );
              })}
            </Stack.Toolbar.Menu>
          ) : null}
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("search")}
            hidden={!research.visible}
            disabled={research.isPending}
            onPress={research.research}
          >
            {research.isPending ? "Searching…" : research.label}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("openExternal")}
            hidden={!artistName || !title}
            onPress={handleLastFm}
          >
            View on Last.fm
          </Stack.Toolbar.MenuAction>
          {pluginMenuSection(pluginActions)}
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("delete")}
            // Native menus only offer the platform destructive style, so this
            // red is the system red rather than the theme's error token.
            destructive
            hidden={!deleteAlbum.canDelete}
            disabled={deleteAlbum.isPending}
            onPress={deleteAlbum.confirmDelete}
          >
            Delete Album
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      <Animated.ScrollView {...scrollProps}>
        <View style={[sidePadding, styles.content]}>
          <DetailHero
            name={title}
            artist={{
              name: artistName,
              onPress: artistRef ? openArtist : undefined,
            }}
            tint={tint}
            artwork={
              <View
                style={[styles.cover, { width: coverSize, height: coverSize }]}
              >
                <CoverArtImage
                  type="album"
                  mbid={albumMbid}
                  coverUrl={coverUrl}
                  size={coverSize}
                  borderRadius={0}
                />
              </View>
            }
          >
            <Text variant="caption" style={{ color: heroColors.subtle }}>
              {heroMeta.flatMap((part, index) =>
                index > 0 ? [" · ", part] : [part],
              )}
            </Text>
            {previewRelease && editions.libraryEdition ? (
              <View style={styles.editionNote}>
                <Text
                  variant="caption"
                  style={[styles.centered, { color: heroColors.subtle }]}
                >
                  Your Library has the{" "}
                  {editionLabel(editions.libraryEdition.name)}.
                </Text>
                {canSwitchEdition ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(
                        Haptics.ImpactFeedbackStyle.Medium,
                      );
                      switchEdition.mutate(previewRelease);
                    }}
                    disabled={switchEdition.isPending}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.editionAction,
                      {
                        borderColor: heroColors.faint,
                        opacity: pressed || switchEdition.isPending ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={[
                        styles.editionActionLabel,
                        { color: heroColors.text },
                      ]}
                    >
                      {switchEdition.isPending
                        ? "Switching…"
                        : "Use This Edition"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {album || unfinishedSave ? (
              <View style={styles.chips}>
                {album ? (
                  <AlbumStatusBadge
                    album={album}
                    complete={complete}
                    downloadStatus={downloadStatus}
                    download={download}
                    onPressDownload={downloadSheet.present}
                  />
                ) : null}
                <SaveStatusChip status={unfinishedSave} />
              </View>
            ) : null}
          </DetailHero>

          <PlayRow
            title={title}
            disabled={listRows.length === 0}
            onPlay={() => playList({ shuffled: false })}
            onShuffle={() => playList({ shuffled: true })}
          >
            {/* Shows while the album loads, so the heart doesn't pop in. An
                album that can't be favorited gets Play and Shuffle pills. */}
            {albumLoading || album?.identityKey ? (
              <IconButton
                variant="tinted"
                icon={isFavorite ? "favorited" : "favorite"}
                size={PLAY_ROW_HEIGHT}
                accessibilityLabel={
                  isFavorite
                    ? `Remove ${title} from favorites`
                    : `Add ${title} to favorites`
                }
                onPress={handleToggleFavorite}
              />
            ) : null}
          </PlayRow>

          {albumGroups.tabs && listsTracks && !preview ? (
            <View style={styles.groupTabs}>
              <AlbumViewTabs
                groupsLabel={albumGroups.tabs.tab}
                selected={albumGroups.tabs.view}
                onSelect={albumGroups.tabs.choose}
              />
            </View>
          ) : null}

          {!listsTracks ? (
            <ListStatus
              loading={tracksPending}
              error={
                tracksUnavailable && {
                  message: "Couldn't load this album's tracks",
                  onRetry: () => void refetchTracks(),
                }
              }
              message={
                editionTracksUnavailable
                  ? "Couldn't load this edition's tracks"
                  : "No tracks available"
              }
            />
          ) : preview ? (
            <>
              {preview.rows.map((row, index) => (
                <Fragment key={row.key}>
                  <DiscHeading
                    title={previewHeadings[index]}
                    first={index === 0}
                  />
                  {row.libraryTrack?.streamPath
                    ? renderTrack(
                        row.libraryTrack,
                        row.editionTrack.trackNumber,
                        row.editionTrack.popular,
                      )
                    : renderPreview(row.editionTrack, row.libraryTrack)}
                </Fragment>
              ))}
              {preview.extras.length > 0 ? (
                <SectionLabel style={styles.extrasLabel}>
                  From Other Editions
                </SectionLabel>
              ) : null}
              {preview.extras.map((track) => renderTrack(track))}
            </>
          ) : (
            <>
              {textNumbers ? (
                <NumberWidthProbe
                  lines={textNumbers}
                  onWidth={setMeasuredNumberWidth}
                />
              ) : null}
              {shownRows.map(({ row, section, override }, index) => (
                <Fragment key={row.key}>
                  <AlbumSectionHeading section={section} first={index === 0} />
                  {row.track
                    ? renderTrack(row.track, undefined, undefined, override)
                    : renderPreview(
                        clipTrackByRecording.get(row.missing.id) ?? row.missing,
                      )}
                </Fragment>
              ))}
            </>
          )}
        </View>
      </Animated.ScrollView>

      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
        onDeleted={() => setSongDeleted(true)}
      />
      <AlbumDownloadSheet
        sheet={downloadSheet}
        album={{ title, mbid: albumMbid, coverUrl }}
        download={complete ? null : download}
        complete={complete}
        songsStatus={songsStatus}
        stoppableAlbumId={liveEntry?.canCancel ? managedId : undefined}
        onShowActivity={() => router.push("/activity")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 24,
  },
  cover: {
    borderRadius: COVER_RADIUS,
    overflow: "hidden",
    boxShadow: ARTWORK_SHADOW,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },
  centered: {
    textAlign: "center",
  },
  editionNote: {
    alignItems: "center",
    gap: 8,
  },
  editionAction: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.round,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  editionActionLabel: {
    ...Fonts.semiBold,
  },
  groupTabs: {
    paddingBottom: 8,
  },
  extrasLabel: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
});
