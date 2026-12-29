import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { EmptyState } from "@/components/library/EmptyState";
import { NoHeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { pluginMenuSection } from "@/components/plugins/PluginMenuActions";
import {
  ARTWORK_SHADOW,
  usePlayerColors,
} from "@/components/player/player-colors";
import { IconButton } from "@/components/ui/IconButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { Text } from "@/components/ui/Text";
import { CollectionArtwork } from "./CollectionArtwork";
import { DetailHero } from "@/components/detail/DetailHero";
import { CollectionPage, summaryLine } from "./CollectionPage";
import { FlowAccessGate } from "./FlowAccessGate";
import { PlaylistRecommendedSection } from "./PlaylistRecommendedSection";
import { usePlaylistSettingsMenu } from "./PlaylistSettingsMenu";
import {
  useDeleteSharedPlaylist,
  useDeleteSharedPlaylistTrack,
  useFlowStatus,
  usePlaylistJobs,
  useTrackJobMenu,
} from "@/hooks/flow";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useJobTrackSheet } from "@/hooks/flow/use-job-track-sheet";
import { useCoverTint } from "@/hooks/player/use-cover-color";
import { usePendingPlaylistAdds } from "@/hooks/flow/use-pending-playlist-adds";
import { usePlaylistPlayback } from "@/hooks/flow/use-playlist-playback";
import { useSaveOffline } from "@/hooks/offline/use-save-offline";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import { getFlowArtworkPath } from "@/lib/api/flow";
import { confirmDestructive } from "@/lib/feedback";
import { saveStatusLine } from "@/lib/offline/format";
import { useIsOffline } from "@/lib/offline/network";
import {
  savePlaylist,
  setKeepUpdated,
  useSavedStatus,
} from "@/lib/offline/saved-library";
import { canDeleteSongs } from "@/lib/permissions";
import { isSmartPlaylist } from "@/lib/playlists";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { ShareSheet } from "@/components/share/ShareSheet";
import { useShareSheet } from "@/components/share/use-share-sheet";
import { useHasUserAccount } from "@/hooks/share/use-share-links";
import { playlistShareTarget } from "@/lib/share-links";
import type {
  TrackMenuAction,
  TrackMenuActionId,
} from "@/components/player/track-menu-types";
import { nativeIcon } from "@/constants/icons";
import { checkableMenuItem } from "@/components/ui/MenuOptions";
import type { FlowJob, PlaylistStats, SharedPlaylist } from "@/lib/types/flow";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";

const NO_JOBS: FlowJob[] = [];
const COVER_RADIUS = 12;

export function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <FlowAccessGate
      permission="accessPlaylists"
      message="You don't have access to Playlists"
    >
      <PlaylistLookup id={id} />
    </FlowAccessGate>
  );
}

/**
 * The server's playlist. A saved one opens as the phone kept it until the
 * server answers, which it may never do: a phone on a VPN counts as connected
 * with no way to reach it.
 */
function PlaylistLookup({ id }: { id: string }) {
  const isOffline = useIsOffline();
  const savedItem = useSavedStatus("playlist", id)?.item;
  const saved = savedItem?.kind === "playlist" ? savedItem.playlist : null;
  const { data } = useFlowStatus({
    enabled: !(isOffline && saved),
    hasFallback: !!saved,
  });

  if (saved && (isOffline || !data)) return <PlaylistPage playlist={saved} />;
  if (!data) return <ScreenCenter loading />;

  const playlist = data.staticPlaylists.find((entry) => entry.id === id);
  if (!playlist) {
    return (
      <ScreenCenter>
        <NoHeaderSearchBar />
        <EmptyState icon="warning" message="This playlist no longer exists" />
      </ScreenCenter>
    );
  }

  return (
    <PlaylistPage playlist={playlist} stats={data.staticPlaylistStats?.[id]} />
  );
}

function PlaylistPage({
  playlist,
  stats,
}: {
  playlist: SharedPlaylist;
  stats?: PlaylistStats;
}) {
  // Secondary text that holds its contrast on the tint.
  const heroColors = usePlayerColors();
  const coverSize = useHeroCoverSize();
  const router = useRouter();
  const tint = useCoverTint({
    coverPath: getFlowArtworkPath(playlist.id, playlist.artworkRevision),
  });

  // Failed tracks stay listed, as an album's missing tracks do. The count above
  // them includes them, and the list would otherwise come up short with no reason.
  const { data: liveJobs, isLoading: liveJobsLoading } = usePlaylistJobs(
    playlist.id,
  );
  const canSave = !!liveJobs?.some((job) => job.status === "done");
  const saveOffline = useSaveOffline({
    kind: "playlist",
    id: playlist.id,
    title: playlist.name,
    save:
      canSave && liveJobs
        ? () => savePlaylist({ playlist, jobs: liveJobs })
        : null,
  });
  const savedItem = saveOffline.status?.item;
  const savedJobs = savedItem?.kind === "playlist" ? savedItem.jobs : null;
  const keepUpdated = savedItem?.kind === "playlist" && !!savedItem.keepUpdated;
  // Without Keep Updated, tracks finished since the save aren't on the phone.
  const savedJobIds = useMemo(
    () => new Set(savedJobs?.map((job) => job.id)),
    [savedJobs],
  );
  const holdsEveryTrack =
    saveOffline.status?.state === "saved" &&
    !liveJobs?.some((job) => job.status === "done" && !savedJobIds.has(job.id));
  // A saved playlist still lists and plays its tracks with no connection.
  // Songs added from Recommended show at once, before the server lists them.
  const adding = usePendingPlaylistAdds(liveJobs ?? savedJobs ?? NO_JOBS);
  const { jobs, add: showAdding, drop: dropAdding, isWaiting } = adding;
  const jobsLoading = liveJobsLoading && !savedJobs;
  const saveLine = saveStatusLine(saveOffline.status);
  const collection = useMemo(
    () => ({ ...playlist, kind: "shared" as const }),
    [playlist],
  );
  const { canPlay, playFrom, playAll, shuffle } = usePlaylistPlayback(
    collection,
    jobs,
  );

  const pluginActions = usePluginActions("playlist", {
    playlistId: playlist.id,
  });
  const deletePlaylist = useDeleteSharedPlaylist();
  const deleteTrack = useDeleteSharedPlaylistTrack();
  const settings = usePlaylistSettingsMenu(playlist);
  const share = useShareSheet();
  const openShare = share.open;
  // The link comes from the server.
  const isOffline = useIsOffline();
  const hasAccount = useHasUserAccount();
  const shareTarget = useMemo(
    () =>
      !isOffline && hasAccount
        ? playlistShareTarget({
            id: playlist.id,
            name: playlist.name,
            trackCount: playlist.trackCount,
            artworkRevision: playlist.artworkRevision,
          })
        : null,
    [
      isOffline,
      hasAccount,
      playlist.id,
      playlist.name,
      playlist.trackCount,
      playlist.artworkRevision,
    ],
  );

  // The status and the songs refresh apart, and a song added here is among
  // the songs first.
  const trackCount = Math.max(playlist.trackCount, jobs.length);
  const hasPermission = useHasPermission();
  const offerDeleteSongs =
    trackCount > 0 &&
    !isSmartPlaylist(playlist) &&
    canDeleteSongs(hasPermission);
  const deleteMutate = deletePlaylist.mutate;
  const handleDelete = useCallback(() => {
    // Leaves first: the refetch a delete triggers can drop the playlist from
    // the snapshot and unmount this page, and a callback here would never
    // run. A failure still reports itself from the hook.
    const leaveAndDelete = (deleteTracks: boolean) => {
      router.back();
      deleteMutate({ playlistId: playlist.id, deleteTracks });
    };
    const title = `Delete “${playlist.name}”?`;
    if (!offerDeleteSongs) {
      confirmDestructive({
        title,
        message: "Its tracks stay in the Library.",
        confirm: "Delete",
        onConfirm: () => leaveAndDelete(false),
      });
      return;
    }
    confirmDestructive({
      title,
      message:
        "Its songs stay in the Library unless you delete them too. Songs already in your Library, favorited, or in other playlists always stay.",
      confirm: "Delete Playlist",
      onConfirm: () => leaveAndDelete(false),
      further: {
        confirm: "Delete Playlist and Songs",
        onConfirm: () => leaveAndDelete(true),
      },
    });
  }, [playlist.id, playlist.name, offerDeleteSongs, router, deleteMutate]);

  const { actionsFor: jobActionsFor, runAction: runJobAction } =
    useTrackJobMenu("shared");
  const deleteTrackMutate = deleteTrack.mutate;
  const handleTrackAction = useCallback(
    (job: FlowJob, id: TrackMenuActionId) => {
      if (runJobAction(job, id) || id !== "remove") return;
      confirmDestructive({
        title: `Remove “${job.trackName}” from “${playlist.name}”?`,
        confirm: "Remove",
        onConfirm: () =>
          deleteTrackMutate({ playlistId: playlist.id, jobId: job.id }),
      });
    },
    [runJobAction, deleteTrackMutate, playlist.id, playlist.name],
  );

  const pageActionsFor = useCallback(
    (job: FlowJob): TrackMenuAction[] => [
      ...jobActionsFor(job),
      { id: "remove", title: "Remove Track", destructive: true },
    ],
    [jobActionsFor],
  );
  const trackActions = useJobTrackSheet(
    collection,
    pageActionsFor,
    handleTrackAction,
  );

  // A synced playlist follows its source, so songs can't be added to it. The
  // server's songs load first, so opening the page asks for nothing more, and
  // a saved copy it hasn't answered for offers none.
  const offerRecommendations =
    !playlist.importSource?.syncEnabled && !isOffline && !!liveJobs;
  const { openItem: openTrackSheet } = trackActions;
  const recommendations = useCallback(
    (near: boolean) => (
      <PlaylistRecommendedSection
        playlist={playlist}
        jobs={jobs}
        near={near}
        openSheet={openTrackSheet}
        showAdding={showAdding}
        dropAdding={dropAdding}
      />
    ),
    [playlist, jobs, openTrackSheet, showAdding, dropAdding],
  );
  // A song the server hasn't listed yet has no job to act on.
  const { hasTrackMenu: jobHasTrackMenu } = trackActions;
  const hasTrackMenu = useCallback(
    (job: FlowJob) => !isWaiting(job) && jobHasTrackMenu(job),
    [isWaiting, jobHasTrackMenu],
  );

  const saveState = saveOffline.status?.state ?? null;
  const { remove: removeSave, retry: retrySave } = saveOffline;
  const saveMenu = useMemo(() => {
    const save = (keep: boolean) => {
      if (!liveJobs) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      savePlaylist({ playlist, jobs: liveJobs }, { keepUpdated: keep });
    };
    // Plain elements, not a component, so the Menu sees them as its actions.
    const actions =
      saveState === null
        ? [
            <Stack.Toolbar.MenuAction
              key="save"
              icon={nativeIcon("saveOffline")}
              disabled={!canSave}
              onPress={() => save(false)}
            >
              Save Offline
            </Stack.Toolbar.MenuAction>,
            <Stack.Toolbar.MenuAction
              key="save-updated"
              icon={nativeIcon("keepUpdated")}
              disabled={!canSave}
              onPress={() => save(true)}
            >
              Save Offline and Keep Updated
            </Stack.Toolbar.MenuAction>,
          ]
        : [
            <Stack.Toolbar.MenuAction
              key="keep-updated"
              {...checkableMenuItem(keepUpdated, nativeIcon("keepUpdated"))}
              onPress={() => setKeepUpdated(playlist.id, !keepUpdated)}
            >
              Keep Updated
            </Stack.Toolbar.MenuAction>,
            saveState === "incomplete" ? (
              <Stack.Toolbar.MenuAction
                key="retry"
                icon={nativeIcon("refresh")}
                onPress={retrySave}
              >
                Try Again
              </Stack.Toolbar.MenuAction>
            ) : null,
            <Stack.Toolbar.MenuAction
              key="remove"
              icon={nativeIcon("removeOffline")}
              destructive
              onPress={removeSave}
            >
              {saveState === "saving" || saveState === "waiting"
                ? "Stop Saving"
                : "Remove from Phone"}
            </Stack.Toolbar.MenuAction>,
          ];
    return (
      <Stack.Toolbar.Menu
        icon={saveOffline.icon}
        accessibilityLabel={saveOffline.label}
        disabled={saveOffline.disabled}
      >
        {actions}
      </Stack.Toolbar.Menu>
    );
  }, [
    saveState,
    canSave,
    keepUpdated,
    liveJobs,
    playlist,
    removeSave,
    retrySave,
    saveOffline.icon,
    saveOffline.label,
    saveOffline.disabled,
  ]);

  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        {saveMenu}
        <Stack.Toolbar.Menu
          icon={nativeIcon("more")}
          accessibilityLabel="More actions"
        >
          {shareTarget ? (
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("share")}
              onPress={() => openShare(shareTarget)}
            >
              Share…
            </Stack.Toolbar.MenuAction>
          ) : null}
          {settings.items}
          {pluginMenuSection(pluginActions)}
          {settings.leave ?? (
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("delete")}
              destructive
              onPress={handleDelete}
            >
              Delete Playlist
            </Stack.Toolbar.MenuAction>
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    ),
    [
      shareTarget,
      openShare,
      settings.items,
      settings.leave,
      pluginActions,
      handleDelete,
      saveMenu,
    ],
  );

  const summary = summaryLine(trackCount, stats);

  return (
    <>
      <CollectionPage
        title={playlist.name}
        jobs={jobs}
        jobsLoading={jobsLoading}
        toolbar={toolbar}
        emptyMessage="No tracks yet"
        onPlayTrack={playFrom}
        onTrackMenuPress={trackActions.openJob}
        onQueueTrack={trackActions.queueJob}
        hasTrackMenu={hasTrackMenu}
        // A saved playlist's toolbar already says its tracks are on the phone.
        markSavedTracks={!holdsEveryTrack}
        offerLibraryAdd
        tint={tint}
        footer={offerRecommendations ? recommendations : undefined}
        header={
          <>
            <DetailHero
              name={playlist.name}
              tint={tint}
              artwork={
                <View style={styles.cover}>
                  <CollectionArtwork
                    collection={playlist}
                    kind="playlist"
                    stats={stats}
                    size={coverSize}
                    radius={COVER_RADIUS}
                  />
                </View>
              }
            >
              {playlist.sourceName ? (
                <Text variant="body" style={{ color: heroColors.subtle }}>
                  from {playlist.sourceName}
                </Text>
              ) : null}
              {summary ? (
                <Text variant="caption" style={{ color: heroColors.subtle }}>
                  {summary}
                </Text>
              ) : null}
              {saveLine ? (
                <Text variant="caption" style={{ color: heroColors.subtle }}>
                  {saveLine}
                </Text>
              ) : null}
            </DetailHero>
            <PlayRow
              title={playlist.name}
              disabled={!canPlay}
              onPlay={() => void playAll()}
              onShuffle={() => void shuffle()}
            >
              <IconButton
                variant="tinted"
                icon="edit"
                size={PLAY_ROW_HEIGHT}
                accessibilityLabel={`Edit ${playlist.name}`}
                onPress={() =>
                  router.push({
                    pathname: "/playlist-edit",
                    params: { id: playlist.id },
                  })
                }
              />
            </PlayRow>
          </>
        }
      />
      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
      />
      <ShareSheet target={share.target} onClose={share.close} />
      {settings.sheets}
    </>
  );
}

const styles = StyleSheet.create({
  // Lifts the cover off a tint of its own color.
  cover: {
    borderRadius: COVER_RADIUS,
    boxShadow: ARTWORK_SHADOW,
  },
});
