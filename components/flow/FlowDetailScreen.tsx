import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { EmptyState } from "@/components/library/EmptyState";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { NoHeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { pluginMenuSection } from "@/components/plugins/PluginMenuActions";
import { AppIcon } from "@/components/ui/AppIcon";
import { IconButton } from "@/components/ui/IconButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { Text } from "@/components/ui/Text";
import { CollectionArtwork } from "./CollectionArtwork";
import { DetailHero } from "@/components/detail/DetailHero";
import { CollectionPage } from "./CollectionPage";
import { FlowAccessGate } from "./FlowAccessGate";
import {
  useConvertFlowToStaticPlaylist,
  useDeleteFlow,
  useDownloadSavedFlowTracks,
  useFlowStatusSuspense,
  usePlaylistJobs,
  useSetFlowEnabled,
  useStartFlow,
  useTrackJobMenu,
} from "@/hooks/flow";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useJobTrackSheet } from "@/hooks/flow/use-job-track-sheet";
import { usePlaylistPlayback } from "@/hooks/flow/use-playlist-playback";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import { useAuth } from "@/contexts/auth-context";
import { nativeIcon } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import { confirmDestructive } from "@/lib/feedback";
import {
  countMissingTracks,
  describeFlowRecipe,
  flowActivity,
  formatFlowFreshness,
  formatFlowSchedule,
  formatListLength,
  trackTotal,
  uniqueName,
} from "@/lib/flow-format";
import { flowKeys } from "@/lib/query-keys";
import type {
  Flow,
  FlowJob,
  FlowStatusSnapshot,
  PlaylistStats,
} from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";

const NO_JOBS: FlowJob[] = [];

function trackCountLabel(count: number) {
  return `${count} Track${count === 1 ? "" : "s"}`;
}

export function FlowDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <FlowAccessGate
      permission="accessFlows"
      message="You don't have access to Flows"
    >
      <FlowLookup id={id} />
    </FlowAccessGate>
  );
}

function FlowLookup({ id }: { id: string }) {
  const { data, dataUpdatedAt } = useFlowStatusSuspense();
  const flow = data.flows.find((entry) => entry.id === id);

  if (!flow) {
    return (
      <ScreenCenter>
        <NoHeaderSearchBar />
        <EmptyState icon="warning" message="This flow no longer exists" />
      </ScreenCenter>
    );
  }

  return (
    <FlowPage
      flow={flow}
      stats={data.flowStats[id]}
      status={data}
      statusReceivedAt={dataUpdatedAt}
    />
  );
}

/** The web's line under the recipe: owner, refresh, tracks, length, schedule. */
function flowFacts(
  flow: Flow,
  stats: PlaylistStats | undefined,
  jobs: FlowJob[],
  owner: string | null,
): string {
  if (!flow.enabled) return owner ?? "";
  const found = Math.max(jobs.length, stats?.total ?? 0);
  const total = found > 0 ? found : flow.size;
  const missing = countMissingTracks(jobs);
  const length = formatListLength(
    jobs.reduce((sum, job) => sum + (job.durationMs ?? 0), 0),
  );
  const count =
    jobs.length > 0
      ? `${missing > 0 ? `${total - missing}/` : ""}${trackTotal(total)}${
          length ? `, ${length}` : ""
        }`
      : null;
  return [
    owner,
    formatFlowFreshness(flow.lastRunAt),
    count,
    formatFlowSchedule(flow.scheduleDays, flow.scheduleTime),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A Refresh Now or Turn On sent from here. Aurral answers once it's queued and
 * plans the mix before its status shows the run, so the page says so at once.
 */
type RequestedRun = {
  lastRunAtWhenAsked: number | null;
  queuedAt: number | null;
  seenRunning: boolean;
};

function FlowPage({
  flow,
  stats,
  status,
  statusReceivedAt,
}: {
  flow: Flow;
  stats?: PlaylistStats;
  status: FlowStatusSnapshot;
  statusReceivedAt: number;
}) {
  const colors = useColors();
  const coverSize = useHeroCoverSize();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Failed and cancelled tracks stay listed, so they can be retried before the
  // next run replaces them.
  const { data: jobs = NO_JOBS, isLoading: jobsLoading } = usePlaylistJobs(
    flow.id,
  );
  const collection = useMemo(
    () => ({ ...flow, kind: "flow" as const }),
    [flow],
  );
  const { canPlay, playFrom, playAll, shuffle } = usePlaylistPlayback(
    collection,
    jobs,
  );

  const startFlow = useStartFlow();
  const setEnabled = useSetFlowEnabled();
  const deleteFlow = useDeleteFlow();
  const convertFlow = useConvertFlowToStaticPlaylist();
  const downloadSaved = useDownloadSavedFlowTracks();
  const hasPermission = useHasPermission();
  const canSaveAsPlaylist = hasPermission("accessPlaylists");
  const canDownload = hasPermission("addAlbum");
  const pluginActions = usePluginActions("playlist", { playlistId: flow.id });

  const [requested, setRequested] = useState<RequestedRun | null>(null);
  const runningNow =
    flowActivity({ flow, status, stats })?.phase === "generating";
  if (requested && runningNow && !requested.seenRunning) {
    setRequested({ ...requested, seenRunning: true });
  }
  // Over once the last refresh moves, or once the run has come and gone: one
  // that fails leaves the last refresh where it was. A status that came after
  // Aurral took the request, with its queue idle, means it's over too, for a
  // run too quick to be seen.
  if (
    requested &&
    (flow.lastRunAt !== requested.lastRunAtWhenAsked ||
      (requested.seenRunning && !runningNow) ||
      (requested.queuedAt !== null &&
        statusReceivedAt > requested.queuedAt &&
        !status.operationQueue.processing))
  ) {
    setRequested(null);
  }

  const activity = flowActivity({
    flow,
    status,
    stats,
    rerunning: requested !== null,
  });
  const refreshing =
    activity !== null && !["downloading", "queued"].includes(activity.phase);
  const awaitingRun = flow.enabled && requested !== null;

  const building =
    flow.enabled &&
    jobs.length === 0 &&
    (refreshing ||
      awaitingRun ||
      flow.lastRunAt == null ||
      (stats?.total ?? 0) > 0);
  const canRefresh = flow.enabled && activity === null;

  const owner =
    flow.ownerUsername && flow.ownerUsername !== user?.username
      ? flow.ownerUsername
      : null;
  const recipe = describeFlowRecipe(flow);
  const facts = flowFacts(flow, stats, jobs, owner);
  const statusLine = !flow.enabled
    ? "Off. Turn it on to build a new mix."
    : building
      ? flow.lastRunAt == null
        ? "Building your first mix…"
        : "Building a new mix…"
      : activity?.message;
  const reasonsVary = useMemo(
    () => new Set(jobs.map((job) => job.reason).filter(Boolean)).size > 1,
    [jobs],
  );

  const savedCount = useMemo(
    () => jobs.filter((job) => job.status === "saved").length,
    [jobs],
  );

  // Held from the tap; dropped if Aurral refuses it.
  const requestRun = useCallback(() => {
    setRequested({
      lastRunAtWhenAsked: flow.lastRunAt,
      queuedAt: null,
      seenRunning: false,
    });
    return {
      onSuccess: () =>
        setRequested((run) => run && { ...run, queuedAt: Date.now() }),
      onError: () => setRequested(null),
    };
  }, [flow.lastRunAt]);

  const startMutate = startFlow.mutate;
  const handleRefresh = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    startMutate({ flowId: flow.id, limit: flow.size }, requestRun());
  }, [flow.id, flow.size, startMutate, requestRun]);

  const setEnabledMutate = setEnabled.mutate;
  const handleTurnOn = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setEnabledMutate({ flowId: flow.id, enabled: true }, requestRun());
  };

  const trackCount = jobs.length;
  const handleTurnOff = useCallback(() => {
    confirmDestructive({
      title: `Turn Off “${flow.name}”?`,
      message: `Removes its ${
        trackCount > 0 ? trackTotal(trackCount) : "tracks"
      } and stops refreshes. Turning it back on builds a new mix.`,
      confirm: "Turn Off",
      onConfirm: () => setEnabledMutate({ flowId: flow.id, enabled: false }),
    });
  }, [flow.id, flow.name, trackCount, setEnabledMutate]);

  const convertMutate = convertFlow.mutate;
  const handleConvert = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      `Save “${flow.name}” as a Playlist?`,
      "The playlist keeps the tracks the flow has now.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Save",
          // Read at the press: depending on the lists would rebuild the
          // toolbar whenever any playlist changes. Numbered the way the web
          // does, so a second save of the same flow doesn't fail on the name.
          onPress: () => {
            const latest = queryClient.getQueryData<FlowStatusSnapshot>(
              flowKeys.status(),
            );
            convertMutate({
              flowId: flow.id,
              name: uniqueName(
                [
                  ...(latest?.staticPlaylists ?? []).map((entry) => entry.name),
                  ...(latest?.flows ?? []).map((entry) => entry.name),
                ],
                `${flow.name} Static`,
              ),
            });
          },
        },
      ],
    );
  }, [flow.id, flow.name, queryClient, convertMutate]);

  const downloadSavedMutate = downloadSaved.mutate;
  const handleDownloadSaved = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    downloadSavedMutate(flow.id);
  }, [flow.id, downloadSavedMutate]);

  const deleteMutate = deleteFlow.mutate;
  const handleDelete = useCallback(() => {
    confirmDestructive({
      title: `Delete “${flow.name}”?`,
      message: "Removes this flow, its tracks, and its schedule.",
      confirm: "Delete",
      // Leaves first: the refetch a delete triggers can drop the flow from the
      // snapshot and unmount this page, and a callback here would never run. A
      // failure still reports itself from the hook.
      onConfirm: () => {
        router.back();
        deleteMutate(flow.id);
      },
    });
  }, [flow.id, flow.name, router, deleteMutate]);

  const openEdit = useCallback(
    () => router.push({ pathname: "/flow-edit", params: { id: flow.id } }),
    [router, flow.id],
  );

  const { actionsFor: jobActionsFor, runAction: runJobAction } =
    useTrackJobMenu("flow");
  const trackActions = useJobTrackSheet(
    collection,
    jobActionsFor,
    runJobAction,
  );

  const isConvertPending = convertFlow.isPending;
  const isDownloadPending = downloadSaved.isPending;
  const hasReadyTracks = (stats?.done ?? 0) > 0;
  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        {flow.enabled ? (
          <Stack.Toolbar.Button
            icon={nativeIcon("refresh")}
            accessibilityLabel="Refresh Now"
            disabled={!canRefresh}
            onPress={handleRefresh}
          >
            Refresh Now
          </Stack.Toolbar.Button>
        ) : null}
        <Stack.Toolbar.Menu
          icon={nativeIcon("more")}
          accessibilityLabel="More actions"
        >
          {canDownload && savedCount > 0 ? (
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("download")}
              disabled={isDownloadPending}
              onPress={handleDownloadSaved}
            >
              {`Download ${trackCountLabel(savedCount)}`}
            </Stack.Toolbar.MenuAction>
          ) : null}
          {canSaveAsPlaylist ? (
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("convertToStatic")}
              disabled={isConvertPending || !hasReadyTracks}
              onPress={handleConvert}
            >
              Save as Playlist
            </Stack.Toolbar.MenuAction>
          ) : null}
          {flow.enabled ? (
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("turnOff")}
              onPress={handleTurnOff}
            >
              Turn Off
            </Stack.Toolbar.MenuAction>
          ) : null}
          {pluginMenuSection(pluginActions)}
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("delete")}
            destructive
            onPress={handleDelete}
          >
            Delete Flow
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    ),
    [
      flow.enabled,
      canRefresh,
      canSaveAsPlaylist,
      canDownload,
      isConvertPending,
      isDownloadPending,
      hasReadyTracks,
      savedCount,
      pluginActions,
      handleRefresh,
      handleDownloadSaved,
      handleConvert,
      handleTurnOff,
      handleDelete,
    ],
  );

  return (
    <>
      <CollectionPage
        title={flow.name}
        jobs={jobs}
        jobsLoading={jobsLoading || building}
        toolbar={toolbar}
        emptyMessage={
          flow.enabled
            ? "This refresh found no tracks. Try fewer tags, a wider year range, or another source."
            : null
        }
        emptyAction={
          flow.enabled ? { label: "Edit Flow", onPress: openEdit } : undefined
        }
        showReasons={reasonsVary}
        onPlayTrack={playFrom}
        onTrackMenuPress={trackActions.openJob}
        onQueueTrack={trackActions.queueJob}
        hasTrackMenu={trackActions.hasTrackMenu}
        header={
          <>
            <DetailHero
              name={flow.name}
              artwork={
                <View style={!flow.enabled && styles.off}>
                  <CollectionArtwork
                    collection={flow}
                    kind="flow"
                    stats={stats}
                    size={coverSize}
                    radius={12}
                  />
                </View>
              }
            >
              {recipe ? (
                <Text
                  variant="body"
                  style={[styles.centered, { color: colors.text }]}
                >
                  {recipe}
                </Text>
              ) : null}
              {facts ? (
                <Text variant="caption" style={styles.centered}>
                  {facts}
                </Text>
              ) : null}
              {statusLine ? (
                <View style={styles.status}>
                  {flow.enabled ? (
                    <AppIcon
                      name={
                        activity?.phase === "downloading"
                          ? "download"
                          : activity?.phase === "queued"
                            ? "time"
                            : "refresh"
                      }
                      size={14}
                      color={colors.subtle}
                    />
                  ) : null}
                  <Text variant="caption" style={styles.centered}>
                    {statusLine}
                  </Text>
                </View>
              ) : null}
            </DetailHero>
            {flow.enabled ? (
              <PlayRow
                title={flow.name}
                disabled={!canPlay}
                onPlay={() => void playAll()}
                onShuffle={() => void shuffle()}
              >
                <EditButton name={flow.name} onPress={openEdit} />
              </PlayRow>
            ) : (
              <View style={styles.turnOnRow}>
                {/* Holds Shuffle's place, so Turn On sits where Play does. */}
                <View style={styles.slot} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Turn on ${flow.name}`}
                  disabled={setEnabled.isPending}
                  onPress={handleTurnOn}
                  style={({ pressed }) => [
                    styles.turnOn,
                    {
                      backgroundColor: colors.brand,
                      opacity: setEnabled.isPending ? 0.5 : pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    variant="body"
                    style={[
                      styles.turnOnLabel,
                      { color: colors.buttonPrimaryText },
                    ]}
                  >
                    Turn On
                  </Text>
                </Pressable>
                <EditButton name={flow.name} onPress={openEdit} />
              </View>
            )}
          </>
        }
      />
      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
      />
    </>
  );
}

function EditButton({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <IconButton
      variant="tinted"
      icon="edit"
      size={PLAY_ROW_HEIGHT}
      accessibilityLabel={`Edit ${name}`}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  off: {
    opacity: 0.55,
  },
  centered: {
    textAlign: "center",
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 2,
  },
  turnOnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  slot: {
    width: PLAY_ROW_HEIGHT,
  },
  turnOn: {
    alignItems: "center",
    justifyContent: "center",
    width: PLAY_ROW_HEIGHT * 3,
    height: PLAY_ROW_HEIGHT,
    borderRadius: PLAY_ROW_HEIGHT / 2,
    borderCurve: "continuous",
  },
  turnOnLabel: {
    ...Fonts.semiBold,
  },
});
