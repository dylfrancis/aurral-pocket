import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeSyntheticEvent,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SearchBarTextEventData } from "react-native-screens";
import { Stack } from "expo-router";

import { ScrollHeaderTitle } from "@/components/artist/ArtistDetailLayout";
import { EmptyState } from "@/components/library/EmptyState";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { CoverTintBackdrop } from "@/components/player/CoverTintBackdrop";
import { Text } from "@/components/ui/Text";
import { PlaylistTrackRow } from "./PlaylistTrackRow";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { useSidePadding } from "@/hooks/use-side-insets";
import {
  isPlayableJob,
  type PlaybackCollection,
} from "@/lib/player/track-item";
import type { FlowJob, PlaylistStats } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

type TrackRowItem = { job: FlowJob; position: number };

/** The play row sits below the fade, on the plain background the brand green is made for. */
const HERO_FADE_STOPS = [0.35, 1] as const;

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
}: Props) {
  const colors = useColors();
  useBackSwipeStrip();
  const insets = useSafeAreaInsets();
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

  const { scrollY, scrollHandler } = usePageScroll();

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
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="automatic"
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
          // The automatic inset already clears the iOS tab bar.
          paddingBottom: (IS_IOS ? 0 : insets.bottom) + 16,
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
        ListEmptyComponent={
          jobsLoading ? (
            <ActivityIndicator style={styles.loader} color={colors.brand} />
          ) : trimmedQuery ? (
            <EmptyState
              icon="search"
              message={`No results matching “${trimmedQuery}”`}
            />
          ) : (
            <Text variant="caption" style={styles.emptyText}>
              {emptyMessage}
            </Text>
          )
        }
      />
    </View>
  );
}

export function CollectionHero({
  artwork,
  name,
  children,
  tint,
}: {
  artwork: ReactNode;
  name: string;
  children: ReactNode;
  /** The cover's color behind the hero, fading out at its foot. Pass it to `CollectionPage` too. */
  tint?: string;
}) {
  const { paddingLeft, paddingRight } = useSidePadding();
  const windowHeight = useWindowDimensions().height;
  return (
    <View style={styles.hero}>
      {tint ? (
        // Out under the side rail, past the page's own padding.
        <View
          style={[styles.tint, { left: -paddingLeft, right: -paddingRight }]}
        >
          <CoverTintBackdrop
            tint={tint}
            fadeStops={HERO_FADE_STOPS}
            // Above the hero: the list's top padding, the iOS header and the
            // room a pull-down opens.
            bleed={windowHeight}
            // Android's header can't ease, so the hero switches with it.
            animated={IS_IOS}
          />
        </View>
      ) : null}
      {artwork}
      <Text variant="title" style={styles.name}>
        {name}
      </Text>
      {children}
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
  hero: {
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 8,
  },
  tint: {
    position: "absolute",
    top: 0,
    bottom: 0,
    pointerEvents: "none",
  },
  name: {
    textAlign: "center",
    marginTop: 8,
  },
  loader: {
    paddingVertical: 32,
  },
  emptyText: {
    textAlign: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
});
