import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import { AppIcon } from "@/components/ui/AppIcon";
import * as Haptics from "expo-haptics";
import { ActivityRow } from "@/components/activity/ActivityRow";
import { ActivityActionsSheet } from "@/components/activity/ActivityActionsSheet";
import { ActivityCauseCards } from "@/components/activity/ActivityCauseCards";
import { EmptyState } from "@/components/library/EmptyState";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import { UnfinishedSaveRow } from "@/components/offline/UnfinishedSaveRow";
import { UnfinishedSaveSheet } from "@/components/offline/UnfinishedSaveSheet";
import { useSheet } from "@/components/ui/AppSheet";
import { PillRow } from "@/components/ui/PillRow";
import { Text } from "@/components/ui/Text";
import { useAuth } from "@/contexts/auth-context";
import {
  useActivityCounts,
  useActivityPages,
} from "@/hooks/activity/use-activity";
import { useActivityDownloadStatuses } from "@/hooks/activity/use-activity-download-statuses";
import { useActivityJobControls } from "@/hooks/activity/use-activity-job-controls";
import {
  useCancelQueuedDownloads,
  usePauseQueue,
} from "@/hooks/activity/use-queue-controls";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useOpenPlaylist } from "@/hooks/flow/use-open-playlist";
import {
  unfinishedSaveKey,
  useUnfinishedSaves,
  type UnfinishedSave,
} from "@/hooks/offline/use-unfinished-saves";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { useDeviceName, type DeviceName } from "@/hooks/use-device-name";
import { useTabRootHref } from "@/hooks/use-tab-bar";
import { ApiError } from "@/lib/api/client";
import { confirmDestructive } from "@/lib/feedback";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import { useWhenBackOnTailnet } from "@/lib/tailscale";
import {
  activityArtistMbid,
  albumRequestLibraryId,
  historyPlaylistId,
  type ActivityItem,
  type ActivityStatus,
} from "@/lib/types/activity";
import {
  ACTIVITY_EMPTY_STATES,
  ACTIVITY_VIEWS,
  describeActivityCause,
  stoppableAlbumId,
  type ActivityView,
} from "@/lib/activity-views";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import {
  FILTER_MENU_ICON,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { nativeIcon } from "@/constants/icons";
import { Radius } from "@/constants/theme";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";

const LIST_PADDING_HORIZONTAL = 16;
const LIST_PADDING_VERTICAL = 12;

/** Whose work the list shows: Aurral's downloads, or this device's saves. */
type ActivityPlace = "server" | "device";

const DEVICE_PILL: Record<DeviceName, string> = {
  iPhone: "On iPhone",
  iPad: "On iPad",
  phone: "On Phone",
  tablet: "On Tablet",
};

type ActivityEntry = ActivityItem | UnfinishedSave;

const isSave = (entry: ActivityEntry): entry is UnfinishedSave =>
  "saved" in entry;

const entryKey = (entry: ActivityEntry) =>
  isSave(entry) ? unfinishedSaveKey(entry) : entry.id;

const entryType = (entry: ActivityEntry) => (isSave(entry) ? "save" : "server");

type ActivityListProps = {
  view: ActivityView;
  /** Shows another view. The Activity tab replaces the screen with it. */
  onSwitchView?: (view: ActivityView) => void;
};

/**
 * One view of Aurral's activity, or the saves this device still has to finish.
 * Each view gets a list of its own, so its status and cause filters are its
 * own.
 */
export function ActivityList({ view, onSwitchView }: ActivityListProps) {
  const router = useRouter();
  const openArtist = useOpenArtist();
  const colors = useColors();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const hasPermission = useHasPermission();
  const openPlaylist = useOpenPlaylist();
  const tabRootHref = useTabRootHref();
  const actionsSheet = useSheet();
  const deviceName = useDeviceName();
  const [place, setPlace] = useState<ActivityPlace>("server");
  const onDevice = place === "device";
  const saves = useUnfinishedSaves();
  const [selectedSave, setSelectedSave] = useState<UnfinishedSave | null>(null);
  const [selected, setSelected] = useState<ActivityItem | null>(null);
  const [statusFilter, setStatusFilter] = useState<ActivityStatus | null>(null);
  const [causeFilter, setCauseFilter] = useState<string | null>(null);
  // Held here, not in the rows, which the list recycles.
  const [openAlbumIds, setOpenAlbumIds] = useState<string[]>([]);

  const activity = useActivityPages(view, {
    status: statusFilter,
    cause: causeFilter,
  });
  const { items, page, loadError, refetch } = activity;
  useWhenBackOnTailnet(
    refetch,
    loadError instanceof ApiError && loadError.isNetworkError,
  );
  const counts = useActivityCounts();
  const { data: downloadStatuses } = useActivityDownloadStatuses(items);
  const cancelQueued = useCancelQueuedDownloads();
  const pauseQueue = usePauseQueue();

  // Aurral ignores a cause it no longer has queued, so the filter lets it go
  // too, rather than coming back when a new group takes the same key.
  const appliedCause = page?.cause ?? null;
  if (causeFilter && page && !activity.isPlaceholderData && !appliedCause) {
    setCauseFilter(null);
  }

  const downloadEntryFor = useCallback(
    (item: ActivityItem) => {
      const albumId = albumRequestLibraryId(item);
      return albumId ? downloadStatuses?.[albumId] : undefined;
    },
    [downloadStatuses],
  );

  const { refreshing, onRefresh } = usePullToRefresh(
    activity.refresh,
    "Couldn't refresh activity",
  );

  const jobControlsFor = useActivityJobControls();
  const rowHasActions = useCallback(
    (item: ActivityItem) => {
      if (jobControlsFor(item)) return true;
      return (
        !!stoppableAlbumId(item, downloadEntryFor(item)?.status) &&
        hasPermission("addAlbum")
      );
    },
    [jobControlsFor, downloadEntryFor, hasPermission],
  );

  // Playlist links need accessPlaylists: both lists and the lookup behind them
  // answer 403 without it. A blocked track's row is skipped because its inline
  // Approve and Deny sit on the row, and a near miss must not navigate away
  // from the decision.
  const canAccessPlaylists = hasPermission("accessPlaylists");
  const rowPressHandler = useCallback(
    (item: ActivityItem) => {
      if (item.children?.length) {
        return () => {
          void Haptics.selectionAsync();
          setOpenAlbumIds((ids) =>
            ids.includes(item.id)
              ? ids.filter((id) => id !== item.id)
              : [...ids, item.id],
          );
        };
      }
      const mbid = activityArtistMbid(item);
      // An artist no longer in the library opens the Browse page, which
      // takes its title from the route.
      if (mbid) return () => openArtist({ mbid, name: item.artistName ?? "" });
      if (!canAccessPlaylists) return undefined;
      if (item.status === "blocked") return undefined;
      const playlistId = historyPlaylistId(item);
      return playlistId ? () => void openPlaylist(playlistId) : undefined;
    },
    [openArtist, canAccessPlaylists, openPlaylist],
  );

  const presentActions = actionsSheet.present;
  const handleLongPress = useCallback(
    (item: ActivityItem) => {
      setSelected(item);
      presentActions();
    },
    [presentActions],
  );

  const savePressHandler = useCallback(
    (save: UnfinishedSave) => {
      // Every tab has the album page, so only these two leave for Library.
      if (!("item" in save)) {
        return () => router.navigate("/(app)/(tabs)/(library)/favorites");
      }
      const { item } = save;
      if (item.kind === "album")
        return () => router.push(savedAlbumRoute(item));
      if (item.kind === "song") return undefined;
      return () =>
        router.navigate({
          pathname: "/(app)/(tabs)/(library)/playlist/[id]",
          params: { id: item.id },
        });
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item: entry }: { item: ActivityEntry }) =>
      isSave(entry) ? (
        <UnfinishedSaveRow
          save={entry}
          onPress={savePressHandler(entry)}
          onLongPress={() => setSelectedSave(entry)}
        />
      ) : (
        <ActivityRow
          item={entry}
          downloadEntry={downloadEntryFor(entry)}
          hasActions={rowHasActions(entry)}
          canPreview={canAccessPlaylists}
          showTracks={openAlbumIds.includes(entry.id)}
          onPress={rowPressHandler(entry)}
          onLongPress={() => handleLongPress(entry)}
        />
      ),
    [
      savePressHandler,
      downloadEntryFor,
      rowHasActions,
      canAccessPlaylists,
      openAlbumIds,
      rowPressHandler,
      handleLongPress,
    ],
  );

  // The feed updates while the sheet is open, so it offers what the entry
  // allows now, not what it allowed when it was pressed.
  const sheetItem = selected
    ? (items.find((item) => item.id === selected.id) ?? selected)
    : null;
  const activeStatus = sheetItem
    ? downloadEntryFor(sheetItem)?.status
    : undefined;

  const isQueue = view === "queue";
  const paused = isQueue && !!page?.paused;
  const cancelable = isQueue ? (page?.cancelable ?? 0) : 0;
  const causes = isQueue ? (page?.causes ?? []) : [];
  const selectedCause = causes.find((group) => group.key === appliedCause);
  const causeTitle = selectedCause
    ? describeActivityCause(selectedCause).title
    : null;

  const confirmCancel = () => {
    const downloads = `${cancelable} ${cancelable === 1 ? "download" : "downloads"}`;
    confirmDestructive({
      title: causeTitle
        ? `Cancel Downloads in “${causeTitle}”?`
        : "Cancel All Downloads?",
      message: `${downloads} will stop. You can retry each one from History.`,
      confirm: causeTitle ? "Cancel Downloads" : "Cancel All",
      cancel: "Keep",
      onConfirm: () => cancelQueued.mutate(appliedCause),
    });
  };

  // A lone All pill, or a row of zeros over the empty state, filters nothing.
  // Review is itself a status, so it has none.
  const statusOptions = view === "review" ? [] : (page?.filters ?? []);
  const total = page?.total ?? 0;
  const statusPills =
    statusOptions.length > 0 && (total > 0 || statusFilter) ? (
      <View style={styles.pills}>
        <PillRow
          size="small"
          items={[{ id: "all", label: "All", count: total }, ...statusOptions]}
          selected={statusFilter ?? "all"}
          onSelect={(id) => setStatusFilter(id === "all" ? null : id)}
        />
      </View>
    ) : null;
  const listHeader = (
    <>
      <View style={styles.pills}>
        <PillRow<ActivityPlace>
          items={[
            {
              id: "server",
              label: "On Server",
              count: counts?.queue || undefined,
            },
            {
              id: "device",
              label: DEVICE_PILL[deviceName],
              count: saves.length || undefined,
            },
          ]}
          selected={place}
          onSelect={setPlace}
        />
      </View>
      {onDevice ? null : (
        <>
          {paused ? <PausedBanner /> : null}
          <ActivityCauseCards
            causes={causes}
            // The tap, not the server's answer, so a second tap before the
            // page arrives clears it.
            selected={causeFilter}
            onSelect={setCauseFilter}
            inset={LIST_PADDING_HORIZONTAL}
          />
          {statusPills}
        </>
      )}
    </>
  );
  const showDiscoverAction = view === "history" && !statusFilter;

  return (
    <>
      <SettingsToolbar />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={FILTER_MENU_ICON}
          title="Filters"
          accessibilityLabel="Filter activity"
          hidden={onDevice}
        >
          {menuOptionSection(
            "View",
            ACTIVITY_VIEWS.map((entry) => ({
              key: entry.id,
              label: counts?.[entry.id]
                ? `${entry.label} (${counts[entry.id]})`
                : entry.label,
            })),
            view,
            (id) =>
              onSwitchView ? onSwitchView(id) : router.replace(`/${id}`),
          )}
        </Stack.Toolbar.Menu>
        {isQueue && (isAdmin || cancelable > 0) ? (
          <Stack.Toolbar.Menu
            icon={nativeIcon("more")}
            accessibilityLabel="Queue actions"
            hidden={onDevice}
          >
            {isAdmin ? (
              <Stack.Toolbar.MenuAction
                icon={nativeIcon(paused ? "start" : "pauseQueue")}
                disabled={pauseQueue.isPending}
                onPress={() => pauseQueue.mutate(!paused)}
              >
                {paused ? "Resume Queue" : "Pause Queue"}
              </Stack.Toolbar.MenuAction>
            ) : null}
            {cancelable > 0 ? (
              <Stack.Toolbar.MenuAction
                icon={nativeIcon("cancel")}
                destructive
                // Until the chosen cause's page arrives, the count and scope
                // are the previous page's.
                disabled={cancelQueued.isPending || activity.isPlaceholderData}
                onPress={confirmCancel}
              >
                {`Cancel ${causeTitle ?? "All"} (${cancelable})…`}
              </Stack.Toolbar.MenuAction>
            ) : null}
          </Stack.Toolbar.Menu>
        ) : null}
      </Stack.Toolbar>
      <FlashList
        data={onDevice ? saves : items}
        renderItem={renderItem}
        keyExtractor={entryKey}
        getItemType={entryType}
        ItemSeparatorComponent={ItemSeparator}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          onDevice ? (
            <EmptyState
              icon="saveOffline"
              message={`Nothing is saving to this ${deviceName}`}
            />
          ) : activity.isPending ? (
            <ActivityIndicator color={colors.brand} style={styles.loading} />
          ) : loadError ? (
            <EmptyState
              icon="offline"
              message="Failed to load activity"
              actionLabel="Try Again"
              onAction={() => void refetch()}
            />
          ) : (
            <EmptyState
              icon="song"
              message={
                statusFilter || appliedCause
                  ? "No matches"
                  : ACTIVITY_EMPTY_STATES[view].message
              }
              actionLabel={showDiscoverAction ? "Start Discovering" : undefined}
              onAction={
                showDiscoverAction
                  ? () => router.navigate(tabRootHref("discover"))
                  : undefined
              }
            />
          )
        }
        onEndReached={onDevice ? undefined : activity.loadMore}
        onEndReachedThreshold={2}
        maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
        ListFooterComponent={
          activity.isFetchingNextPage && !onDevice ? (
            <ActivityIndicator color={colors.brand} style={styles.footer} />
          ) : null
        }
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          ...styles.listContent,
          backgroundColor: colors.background,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            // Saves come from this device, so there's nothing to ask for.
            onRefresh={onDevice ? undefined : onRefresh}
            enabled={!onDevice}
            tintColor={colors.brand}
          />
        }
      />
      <ActivityActionsSheet
        sheet={actionsSheet}
        request={sheetItem}
        downloadStatus={activeStatus}
      />
      {selectedSave ? (
        <UnfinishedSaveSheet
          save={selectedSave}
          onClose={() => setSelectedSave(null)}
        />
      ) : null}
    </>
  );
}

function ItemSeparator() {
  return <View style={{ height: 8 }} />;
}

function PausedBanner() {
  const colors = useColors();
  return (
    <View
      style={[styles.paused, { backgroundColor: colors.surfaceMid }]}
      accessibilityRole="summary"
    >
      <AppIcon name="pauseQueue" size={20} color={colors.warning} />
      <Text
        variant="caption"
        style={[styles.pausedText, { color: colors.text }]}
      >
        Downloads are paused. Tracks already downloading will finish.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: LIST_PADDING_HORIZONTAL,
    paddingVertical: LIST_PADDING_VERTICAL,
  },
  // The pills scroll edge to edge, past the list's padding.
  pills: {
    marginHorizontal: -LIST_PADDING_HORIZONTAL,
    paddingBottom: 8,
  },
  paused: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    marginBottom: 12,
    borderRadius: Radius.compact,
  },
  pausedText: {
    flex: 1,
  },
  loading: {
    paddingVertical: 64,
  },
  footer: {
    paddingVertical: 16,
  },
});
