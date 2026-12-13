import { useCallback, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, type NativeSyntheticEvent } from "react-native";
import Animated, { useSharedValue } from "react-native-reanimated";
import type { SearchBarTextEventData } from "react-native-screens";
import { Stack } from "expo-router";

import { ListStatus } from "@/components/detail/ListStatus";
import { NearScreen } from "@/components/detail/NearScreen";
import { ScrollHeaderTitle } from "@/components/detail/ScrollHeaderTitle";
import { EmptyState } from "@/components/library/EmptyState";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { PlaylistTrackRow } from "./PlaylistTrackRow";
import { IS_ANDROID } from "@/constants/platform";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useDetailScroll } from "@/hooks/use-detail-scroll";
import { useSidePadding } from "@/hooks/use-side-insets";
import {
  isPlayableJob,
  type PlaybackCollection,
} from "@/lib/player/track-item";
import type { FlowJob, PlaylistStats } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

type TrackRowItem = { job: FlowJob; position: number };

export function summaryLine(total: number, stats?: PlaylistStats) {
  if (total <= 0) return "";
  const tracks = `${total} track${total === 1 ? "" : "s"}`;
  if (!stats) return tracks;
  const done = Math.max(0, Math.min(stats.done, total));
  return done < total ? `${tracks} · ${done} ready` : tracks;
}

type Props = {
  title: string;
  /** Its favorites are starred under its kind and id. */
  collection: Pick<PlaybackCollection, "kind" | "id">;
  jobs: FlowJob[];
  jobsLoading: boolean;
  /**
   * Memoize this with stable handlers: a rebuilt header can drop the Android
   * search icon, and this page re-renders on every keystroke and status update.
   */
  toolbar: ReactNode;
  header: ReactNode;
  emptyMessage: string;
  onPlayTrack: (jobId: string) => void;
  /** Also runs on a long press of the row. */
  onTrackMenuPress: (job: FlowJob) => void;
  /** False leaves the row without ⋯, for a track whose sheet would be empty. */
  hasTrackMenu: (job: FlowJob) => boolean;
  /** A playable track's row swipes to queue it. */
  onQueueTrack: (job: FlowJob, place: QueuePlace) => void;
  /** Rows show ↓ for tracks on the phone. */
  markSavedTracks?: boolean;
  /** Rows offer Add to Library for tracks the Library doesn't have. */
  offerLibraryAdd?: boolean;
  /**
   * The cover's color from useCoverTint. The list then runs under the side
   * rail, as the album page's tint does, and Android's opaque header takes it.
   */
  tint?: string;
  /**
   * Below the songs, hidden with the header during a search. `near` turns true
   * once it nears the screen, so it can wait until then to load.
   */
  footer?: (near: boolean) => ReactNode;
};

export function CollectionPage({
  title,
  collection,
  jobs,
  jobsLoading,
  toolbar,
  header,
  emptyMessage,
  onPlayTrack,
  onTrackMenuPress,
  hasTrackMenu,
  onQueueTrack,
  markSavedTracks = false,
  offerLibraryAdd = false,
  tint,
  footer,
}: Props) {
  const colors = useColors();
  useBackSwipeStrip();
  const sidePadding = useSidePadding();

  // Only narrows the rows. Tracks keep their numbers, and playing a result
  // still queues everything.
  const [searchQuery, setSearchQuery] = useState("");
  const trimmedQuery = searchQuery.trim();
  const rows = useMemo<TrackRowItem[]>(() => {
    const query = trimmedQuery.toLocaleLowerCase();
    return jobs
      .map((job, index) => ({ job, position: index + 1 }))
      .filter(({ job }) =>
        [job.trackName, job.artistName, job.albumName].some((field) =>
          field?.toLocaleLowerCase().includes(query),
        ),
      );
  }, [jobs, trimmedQuery]);
  // Stable, so typing can't rebuild the native header. See ReleaseGrid.
  const handleSearchChange = useCallback(
    (event: NativeSyntheticEvent<SearchBarTextEventData>) =>
      setSearchQuery(event.nativeEvent.text),
    [],
  );
  const handleSearchCancel = useCallback(() => setSearchQuery(""), []);

  // Only the two fields, so a refetched flow or playlist keeps rows as they are.
  const { kind: collectionKind, id: collectionId } = collection;
  const collectionRef = useMemo(
    () => ({ kind: collectionKind, id: collectionId }),
    [collectionKind, collectionId],
  );
  const renderItem = useCallback(
    ({ item: { job, position } }: { item: TrackRowItem }) => (
      <PlaylistTrackRow
        job={job}
        collection={collectionRef}
        position={position}
        // The whole list's, so the slot keeps its width through a search.
        highestNumber={jobs.length}
        onPress={isPlayableJob(job) ? () => onPlayTrack(job.id) : undefined}
        onMenuPress={hasTrackMenu(job) ? onTrackMenuPress : undefined}
        onQueue={isPlayableJob(job) ? onQueueTrack : undefined}
        markSaved={markSavedTracks}
        offerLibraryAdd={offerLibraryAdd}
      />
    ),
    [
      collectionRef,
      jobs.length,
      onPlayTrack,
      onTrackMenuPress,
      hasTrackMenu,
      onQueueTrack,
      markSavedTracks,
      offerLibraryAdd,
    ],
  );

  const { scrollY, scrollProps } = useDetailScroll();
  const contentHeight = useSharedValue(0);
  const onContentSizeChange = useCallback(
    (_width: number, height: number) => contentHeight.set(height),
    [contentHeight],
  );

  // The opaque header carries the tint, so it meets the hero's without a
  // seam. iOS draws the hero's own tint under its header. Held, so typing a
  // search doesn't set the header's options again.
  const tintedHeaderOptions = useMemo(
    () =>
      IS_ANDROID && tint ? { headerStyle: { backgroundColor: tint } } : null,
    [tint],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollHeaderTitle name={title} scrollY={scrollY} />
      {tintedHeaderOptions ? (
        <Stack.Screen options={tintedHeaderOptions} />
      ) : null}
      <HeaderSearchBar
        onChangeText={handleSearchChange}
        onCancelButtonPress={handleSearchCancel}
      />
      {toolbar}

      <Animated.FlatList
        data={rows}
        renderItem={renderItem}
        keyExtractor={(row: TrackRowItem) => row.job.id}
        keyboardShouldPersistTaps="handled"
        {...scrollProps}
        onContentSizeChange={footer ? onContentSizeChange : undefined}
        // Out to the screen's edges, past the route's padding for the side
        // rail, so the tint runs under it. The rows keep to the same place.
        style={
          tint
            ? {
                marginLeft: -sidePadding.paddingLeft,
                marginRight: -sidePadding.paddingRight,
              }
            : undefined
        }
        contentContainerStyle={{
          ...scrollProps.contentContainerStyle,
          ...(tint ? sidePadding : null),
        }}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {/* The cover and the keyboard would fill the screen and hide the
                results. Hidden, not unmounted, so the cover doesn't reload. */}
            <View style={trimmedQuery ? styles.hidden : undefined}>
              {header}
            </View>
          </View>
        }
        ListFooterComponent={
          footer ? (
            <View style={trimmedQuery ? styles.hidden : undefined}>
              <NearScreen scrollY={scrollY} contentHeight={contentHeight}>
                {footer}
              </NearScreen>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          trimmedQuery && !jobsLoading ? (
            <EmptyState
              icon="search"
              message={`No results matching “${trimmedQuery}”`}
            />
          ) : (
            <ListStatus loading={jobsLoading} message={emptyMessage} />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  listHeader: {
    paddingTop: 24,
  },
  hidden: {
    display: "none",
  },
});
