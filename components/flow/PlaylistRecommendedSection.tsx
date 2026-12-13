import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
} from "react";
import { StyleSheet, View } from "react-native";
import { ListStatus } from "@/components/detail/ListStatus";
import type { useTrackActions } from "@/components/library/TrackActionsSheet";
import type { TrackMenuAction } from "@/components/player/track-menu-types";
import { Chip } from "@/components/ui/Chip";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import {
  rowPlayerId,
  usePreviewPlayback,
  useRowLinks,
} from "@/hooks/discover/use-preview-rows";
import { useAddSharedPlaylistTracks } from "@/hooks/flow/use-flow-mutations";
import { usePlaylistRecommendations } from "@/hooks/flow/use-playlist-recommendations";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { editorialContext } from "@/lib/discover/editorial-queue";
import { notifyDone, notifyError } from "@/lib/feedback";
import { stopPreview } from "@/lib/player/preview-watch";
import { recommendationRequest } from "@/lib/library-downloads";
import {
  SHOWN_RECOMMENDATIONS,
  recommendationIdPrefix,
  recommendationItem,
  recommendationLinks,
  recommendationPendingJob,
  recommendationPlaylistTrack,
  type RecommendationRow,
} from "@/lib/playlist-recommendations";
import { songPageLinks } from "@/lib/song-links";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import { RecommendedTrackRow } from "./RecommendedTrackRow";

type Props = {
  playlist: SharedPlaylist;
  /** The playlist's songs, which the suggestions leave out. */
  jobs: FlowJob[];
  /** Nothing is read until the section comes close to the screen. */
  near: boolean;
  /** The page's own track sheet, which the rows' ⋯ opens. */
  openSheet: ReturnType<typeof useTrackActions>["openItem"];
  /** Lists a song at the playlist's end as its add goes out. */
  showAdding: (job: FlowJob) => void;
  /** Takes it off again when the add fails. */
  dropAdding: (id: string) => void;
};

/**
 * Songs to add, under a static playlist's own. A tap plays only that song.
 * Hidden when there's nothing to suggest.
 */
export function PlaylistRecommendedSection({
  playlist,
  jobs,
  near,
  openSheet,
  showAdding,
  dropAdding,
}: Props) {
  const {
    source,
    shown,
    usedUp,
    isPending,
    isError,
    isFetching,
    refresh,
    retry,
  } = usePlaylistRecommendations(playlist.id, jobs, near);
  // A clip started here ends when the page goes, as on other song pages, and
  // gives the queue back.
  const stopOwnPreview = useCallback(
    () => stopPreview(recommendationIdPrefix(playlist.id)),
    [playlist.id],
  );
  useEffect(() => stopOwnPreview, [stopOwnPreview]);
  const { lookupRowId, openRowAlbum, openRowArtist } =
    useRowLinks(stopOwnPreview);
  const context = useMemo(
    () => editorialContext({ name: `${playlist.name} · Recommended` }),
    [playlist.name],
  );

  const openRowActions = useCallback(
    (row: RecommendationRow) => {
      const { track } = row;
      const item = recommendationItem(row);
      const links =
        track.owned && item
          ? songPageLinks(item, context)
          : recommendationLinks(track);
      // A song with no MusicBrainz id for its album or artist looks it up by
      // name, as Trending's rows do.
      const lookups: TrackMenuAction[] = [
        ...(!links.album && track.albumName
          ? [{ id: "album" as const, title: "Go to Album" }]
          : []),
        ...(!links.artist
          ? [{ id: "artist" as const, title: "Go to Artist" }]
          : []),
      ];
      openSheet(item, context, {
        title: track.trackName,
        // A clip is only a cut of the song, not a file to keep.
        canSaveOffline: !!track.owned,
        libraryRequest: track.owned
          ? undefined
          : { request: recommendationRequest(track) },
        links,
        playlistTrack: recommendationPlaylistTrack(track),
        extras:
          lookups.length > 0
            ? {
                actions: lookups,
                onAction: (id) =>
                  id === "album" ? openRowAlbum(row) : openRowArtist(row),
              }
            : undefined,
      });
    },
    [openSheet, context, openRowAlbum, openRowArtist],
  );

  const { queueSong } = useQueueActions();
  const queueRow = useCallback(
    (row: RecommendationRow, place: QueuePlace) => {
      const item = recommendationItem(row);
      if (item) void queueSong({ item, album: context }, place);
    },
    [queueSong, context],
  );

  // Per call, since a mutation's own callbacks fire only for its latest call.
  const { mutateAsync: addTracks } = useAddSharedPlaylistTracks();
  // A second tap can land before the row leaves.
  const sending = useRef(new Set<string>());
  const addRow = useCallback(
    ({ id, track }: RecommendationRow) => {
      if (sending.current.has(id)) return;
      sending.current.add(id);
      // In the playlist at once, which takes it out of the suggestions. The
      // server runs the add in its own time.
      const job = recommendationPendingJob(playlist.id, track);
      showAdding(job);
      void addTracks({
        playlistId: playlist.id,
        tracks: [recommendationPlaylistTrack(track)],
      })
        .then(
          () => {
            notifyDone(`Added "${track.trackName}" to "${playlist.name}"`);
          },
          (error: unknown) => {
            dropAdding(job.id);
            notifyError("Couldn't add track", error);
          },
        )
        .finally(() => sending.current.delete(id));
    },
    [addTracks, playlist.id, playlist.name, showAdding, dropAdding],
  );

  const loading = !near || isPending;
  if (!loading && !isError && !usedUp && shown.length === 0) return null;

  const fromDiscover = source === "discover" || (!source && jobs.length === 0);

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Recommended"
        trailing={
          <Chip
            label="Refresh"
            icon="refresh"
            variant="neutral"
            size="md"
            loading={near && isFetching}
            disabled={!near}
            onPress={refresh}
            accessibilityLabel="Refresh recommendations"
          />
        }
      />
      <Text variant="caption" style={styles.subtitle}>
        {fromDiscover
          ? "Based on your Discover recommendations"
          : "Based on what's in this playlist"}
      </Text>
      {isError ? (
        <ListStatus
          error={{ message: "Couldn't load recommendations", onRetry: retry }}
          message=""
        />
      ) : loading ? (
        <RecommendedSkeleton />
      ) : usedUp ? (
        <Text variant="caption" style={styles.usedUp}>
          You added all of these. Refresh for more.
        </Text>
      ) : (
        <RecommendedRows
          rows={shown}
          playlistName={playlist.name}
          lookupRowId={lookupRowId}
          onAdd={addRow}
          onOpenActions={openRowActions}
          onQueue={queueRow}
        />
      )}
    </View>
  );
}

/**
 * The rows, apart from the section, because following the player re-renders
 * on every tick: nothing above them listens before they show.
 */
function RecommendedRows({
  rows,
  lookupRowId,
  ...handlers
}: {
  rows: RecommendationRow[];
  lookupRowId: string | null;
} & Pick<
  ComponentProps<typeof RecommendedTrackRow>,
  "playlistName" | "onAdd" | "onOpenActions" | "onQueue"
>) {
  const { togglePreview } = usePreviewPlayback();
  return rows.map((row) => (
    <RecommendedTrackRow
      key={row.id}
      row={row}
      playerId={rowPlayerId(row)}
      isLookingUpLink={lookupRowId === row.id}
      onPress={togglePreview}
      {...handlers}
    />
  ));
}

function RecommendedSkeleton() {
  return (
    <View accessible accessibilityLabel="Loading recommendations">
      {Array.from({ length: SHOWN_RECOMMENDATIONS }, (_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <Skeleton width={44} height={44} borderRadius={6} />
          <View style={styles.skeletonLines}>
            <Skeleton
              width={120 + (index % 3) * 40}
              height={14}
              borderRadius={4}
            />
            <Skeleton
              width={90 + (index % 4) * 25}
              height={11}
              borderRadius={4}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 28,
  },
  subtitle: {
    paddingHorizontal: 16,
    marginTop: -2,
    marginBottom: 6,
  },
  usedUp: {
    paddingHorizontal: 16,
    paddingVertical: 24,
    textAlign: "center",
  },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  skeletonLines: {
    flex: 1,
    gap: 6,
  },
});
