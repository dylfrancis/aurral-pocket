import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ReorderableList, {
  reorderItems,
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from "react-native-reorderable-list";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import {
  feelDragIndexChange,
  feelDragStart,
} from "@/components/ui/drag-haptics";
import { MenuPicker } from "@/components/ui/MenuPicker";
import { RowMenu } from "@/components/ui/RowMenu";
import {
  useRowMenuGate,
  useRowMenuReady,
  type RowMenuGate,
} from "@/components/ui/row-menu-gate";
import { SaveToolbar } from "@/components/ui/SaveToolbar";
import type { RowMenuAction } from "@/components/ui/row-menu";
import { MovePositionSheet } from "@/components/flow/MovePositionSheet";
import { PlaylistCoverEditor } from "@/components/flow/PlaylistCoverEditor";
import { useAuth } from "@/contexts/auth-context";
import { usePlaylistEditSnapshot, useSavePlaylistEdits } from "@/hooks/flow";
import { getPlaylistCoverPick } from "@/lib/api/flow";
import {
  canManagePlaylist,
  SYNC_INTERVALS,
  syncHoursOf,
  syncSourceOf,
} from "@/lib/playlists";
import { flowKeys } from "@/lib/query-keys";
import { Fonts } from "@/constants/theme";
import { IS_IOS } from "@/constants/platform";
import type {
  FlowJob,
  PlaylistCoverDraft,
  SharedPlaylist,
} from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";
import { drawable } from "@/constants/icons";

type Song = {
  jobId: string;
  trackName: string;
  artistName: string;
  albumName: string | null;
};

/**
 * The tab bar and the mini player above it, over the list's end on iOS:
 * 139pt with the home indicator, measured on an iPhone.
 */
const TAB_BARS_OVER_LIST = 105;

/**
 * Each row mounts native views, and by default the list keeps about ten
 * screens of rows mounted on each side, which an 800-song import fills.
 */
const LIST_WINDOW = {
  windowSize: 5,
  initialNumToRender: 14,
  maxToRenderPerBatch: 8,
};

/** A generated cover redraws its title, so it waits for typing to pause. */
const PREVIEW_DELAY_MS = 300;

const toSong = (job: FlowJob): Song => ({
  jobId: job.id,
  trackName: job.trackName,
  artistName: job.artistName,
  albumName: job.albumName,
});

export default function PlaylistEditScreen() {
  const colors = useColors();
  const params = useLocalSearchParams<{ id?: string }>();
  const playlistId = typeof params.id === "string" ? params.id : null;

  // The form edits a one-time snapshot of the playlist. Subscribing to the
  // live status here would reset in-progress draft edits whenever the
  // playlist changes server-side.
  const { snapshot, isLoading } = usePlaylistEditSnapshot(playlistId);

  if (isLoading) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.background }]}>
        <CancelToolbar />
        <ActivityIndicator />
      </View>
    );
  }

  if (!playlistId || !snapshot) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.background }]}>
        <CancelToolbar />
        <Text variant="body">Playlist not found.</Text>
      </View>
    );
  }

  return (
    <PlaylistEditForm
      playlistId={playlistId}
      playlist={snapshot.playlist}
      jobs={snapshot.jobs}
    />
  );
}

function PlaylistEditForm({
  playlistId,
  playlist,
  jobs,
}: {
  playlistId: string;
  playlist: SharedPlaylist;
  jobs: FlowJob[];
}) {
  const colors = useColors();
  const router = useRouter();
  const { user } = useAuth();
  // Its end runs under the tab bar, so a drag there scrolls before the song
  // reaches it.
  const insets = useSafeAreaInsets();
  const autoscrollOffset = {
    start: 0,
    end: IS_IOS ? insets.bottom + TAB_BARS_OVER_LIST : 0,
  };

  const canRename = canManagePlaylist(user, playlist);
  // Whoever manages an import sets its Auto-sync here too, saved with the rest.
  const syncSource = canRename ? syncSourceOf(playlist) : null;
  const savedSyncHours = syncHoursOf(playlist);
  const [syncHours, setSyncHours] = useState(savedSyncHours);
  // A sync puts the source's order back, so the web doesn't offer reordering.
  const canReorder = syncHours === 0;
  const menuGate = useRowMenuGate();
  const original = useMemo(() => jobs.map(toSong), [jobs]);
  const [name, setName] = useState(playlist.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [songs, setSongs] = useState(original);
  const [moving, setMoving] = useState<Song | null>(null);
  const [cover, setCover] = useState<PlaylistCoverDraft | null>(null);
  const [previewTitle, setPreviewTitle] = useState(playlist.name);
  const save = useSavePlaylistEdits();
  const { data: savedPick = null } = useQuery({
    queryKey: flowKeys.coverPick(playlistId),
    queryFn: () => getPlaylistCoverPick(playlistId),
    staleTime: 0,
    enabled: canRename,
  });

  useEffect(() => {
    const timer = setTimeout(() => setPreviewTitle(name), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [name]);

  const moveTo = useCallback((jobId: string, position: number) => {
    setSongs((prev) => {
      const from = prev.findIndex((song) => song.jobId === jobId);
      if (from < 0) return prev;
      const to = Math.min(Math.max(position - 1, 0), prev.length - 1);
      return reorderItems(prev, from, to);
    });
  }, []);

  const remove = useCallback((jobId: string) => {
    setSongs((prev) => prev.filter((song) => song.jobId !== jobId));
  }, []);

  const handleReorder = useCallback(
    ({ from, to }: ReorderableListReorderEvent) => {
      setSongs((prev) => reorderItems(prev, from, to));
    },
    [],
  );

  const handleSave = () => {
    const trimmed = name.trim();
    if (canRename && !trimmed) {
      setNameError("Name is required");
      return;
    }
    const kept = new Set(songs.map((song) => song.jobId));
    const order = songs.map((song) => song.jobId);
    const keptInOldOrder = original
      .filter((song) => kept.has(song.jobId))
      .map((song) => song.jobId);
    const reordered = order.some((id, index) => id !== keptInOldOrder[index]);
    const removed = original
      .filter((song) => !kept.has(song.jobId))
      .map((song) => song.jobId);
    const renamed = canRename && trimmed !== playlist.name;
    const resynced = syncHours !== savedSyncHours;
    // A generated cover shows the name, so a rename draws it again.
    const nextCover =
      cover ??
      (renamed && savedPick
        ? { kind: "generated" as const, pick: savedPick }
        : null);

    if (
      !renamed &&
      !resynced &&
      !reordered &&
      removed.length === 0 &&
      !nextCover
    ) {
      router.back();
      return;
    }
    save.mutate(
      {
        playlistId,
        name: renamed ? trimmed : undefined,
        order: reordered ? order : undefined,
        removed,
        cover: nextCover ?? undefined,
        syncHours: resynced ? syncHours : undefined,
      },
      {
        onSuccess: ({ fallback }) => {
          if (fallback) {
            Burnt.toast({
              title: "No artist photo available. Made a simple cover.",
              preset: "none",
            });
          }
          router.back();
        },
        onError: (err) =>
          Alert.alert("Could not save", err?.message || "Try again."),
      },
    );
  };

  const count = songs.length;
  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<Song>) => (
      <SongRow
        song={item}
        isFirst={index === 0}
        isLast={index === count - 1}
        canReorder={canReorder}
        menuGate={menuGate}
        onMoveTo={moveTo}
        onAskPosition={setMoving}
        onRemove={remove}
        textColor={colors.text}
        subtleColor={colors.subtle}
        separatorColor={colors.separator}
      />
    ),
    [
      count,
      canReorder,
      menuGate,
      moveTo,
      remove,
      colors.text,
      colors.subtle,
      colors.separator,
    ],
  );

  return (
    <>
      <CancelToolbar />
      <SaveToolbar disabled={save.isPending} onPress={handleSave} />
      <ReorderableList
        {...LIST_WINDOW}
        data={songs}
        onReorder={handleReorder}
        onDragStart={feelDragStart}
        onIndexChange={feelDragIndexChange}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        onViewableItemsChanged={menuGate.onViewableItemsChanged}
        viewabilityConfig={menuGate.viewabilityConfig}
        // Under the tab bar at the end. react-native-screens would turn
        // "never" into this anyway, for the first scroll view under a tab.
        contentInsetAdjustmentBehavior="automatic"
        autoscrollThresholdOffset={autoscrollOffset}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: 16, paddingBottom: 32 },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            {canRename ? (
              <PlaylistCoverEditor
                playlist={playlist}
                title={previewTitle}
                draft={cover}
                savedPick={savedPick}
                onDraft={setCover}
                disabled={save.isPending}
              />
            ) : null}
            {canRename ? (
              <Card bordered style={styles.section}>
                <Text
                  variant="subtitle"
                  style={[
                    styles.sectionTitle,
                    { color: colors.text, ...Fonts.semiBold },
                  ]}
                >
                  Name
                </Text>
                <Input
                  value={name}
                  onChangeText={(next) => {
                    setName(next);
                    setNameError(null);
                  }}
                  placeholder="Playlist name"
                  autoCapitalize="words"
                />
                {nameError ? (
                  <Text variant="caption" style={{ color: colors.error }}>
                    {nameError}
                  </Text>
                ) : null}
              </Card>
            ) : null}
            {syncSource ? (
              <Card bordered style={styles.section}>
                <View style={styles.syncHead}>
                  <Text
                    variant="subtitle"
                    style={[
                      styles.sectionTitle,
                      { color: colors.text, ...Fonts.semiBold },
                    ]}
                  >
                    Auto-sync
                  </Text>
                  <MenuPicker
                    accessibilityLabel="Auto-sync"
                    value={String(syncHours)}
                    options={SYNC_OPTIONS}
                    onChange={(value) => setSyncHours(Number(value))}
                  />
                </View>
                <Text variant="caption" style={{ color: colors.subtle }}>
                  {syncHours > 0
                    ? `Keeps the order from ${syncSource}. Choose None to move songs.`
                    : `New songs from ${syncSource} won't come in.`}
                </Text>
              </Card>
            ) : null}
            <View style={styles.songsHead}>
              <Text
                variant="subtitle"
                style={[
                  styles.sectionTitle,
                  { color: colors.text, ...Fonts.semiBold },
                ]}
              >
                Songs
              </Text>
              <Text variant="caption">{count}</Text>
            </View>
            {canReorder ? (
              <Text variant="caption" style={{ color: colors.subtle }}>
                Hold a song and drag it to move it.
              </Text>
            ) : syncSource ? null : (
              <Text variant="caption" style={{ color: colors.subtle }}>
                This playlist syncs from its source, which sets the order.
              </Text>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text variant="caption" style={styles.noSongs}>
            No songs yet. Add some with Add to Playlist.
          </Text>
        }
      />
      {moving ? (
        <MovePositionSheet
          songName={moving.trackName}
          position={songs.findIndex((song) => song.jobId === moving.jobId) + 1}
          count={count}
          onMove={(position) => moveTo(moving.jobId, position)}
          onDismiss={() => setMoving(null)}
        />
      ) : null}
    </>
  );
}

/**
 * Cancel in the back button's place, opposite Save: a word on iOS, and
 * Material's close icon on Android.
 */
function CancelToolbar() {
  const router = useRouter();
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button
        icon={IS_IOS ? undefined : drawable("close")}
        accessibilityLabel="Cancel"
        onPress={() => router.back()}
      >
        Cancel
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

const keyExtractor = (song: Song) => song.jobId;

const SYNC_OPTIONS = SYNC_INTERVALS.map(({ hours, label }) => ({
  value: String(hours),
  label,
}));

type SongRowProps = {
  song: Song;
  isFirst: boolean;
  isLast: boolean;
  canReorder: boolean;
  menuGate: RowMenuGate;
  onMoveTo: (jobId: string, position: number) => void;
  onAskPosition: (song: Song) => void;
  onRemove: (jobId: string) => void;
  textColor: string;
  subtleColor: string;
  separatorColor: string;
};

const SongRow = memo(function SongRow({
  song,
  isFirst,
  isLast,
  canReorder,
  menuGate,
  onMoveTo,
  onAskPosition,
  onRemove,
  textColor,
  subtleColor,
  separatorColor,
}: SongRowProps) {
  const drag = useReorderableDrag();
  const menu = useRowMenuReady(menuGate, song.jobId);
  const subtitle = song.albumName
    ? `${song.artistName} · ${song.albumName}`
    : song.artistName;

  const actions: RowMenuAction[] = [
    ...(canReorder
      ? ([
          {
            key: "top",
            label: "Move to Top",
            icon: "moveToTop",
            disabled: isFirst,
            onPress: () => onMoveTo(song.jobId, 1),
          },
          {
            key: "bottom",
            label: "Move to Bottom",
            icon: "moveToBottom",
            disabled: isLast,
            onPress: () => onMoveTo(song.jobId, Number.MAX_SAFE_INTEGER),
          },
          {
            key: "position",
            label: "Move to…",
            icon: "moveTo",
            disabled: isFirst && isLast,
            onPress: () => onAskPosition(song),
          },
        ] satisfies RowMenuAction[])
      : []),
    {
      key: "remove",
      label: "Remove",
      icon: "removeFromList",
      destructive: true,
      onPress: () => onRemove(song.jobId),
    },
  ];

  // Its parts are separate, so VoiceOver and TalkBack reach the menu and the
  // handle as well as the song.
  return (
    <View style={[styles.row, { borderColor: separatorColor }]}>
      <Pressable
        onLongPress={canReorder ? drag : undefined}
        delayLongPress={200}
        style={styles.rowBody}
        accessibilityLabel={`${song.trackName}, ${subtitle}`}
      >
        <Text
          variant="body"
          numberOfLines={1}
          style={{ color: textColor, ...Fonts.medium }}
        >
          {song.trackName}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {subtitle}
        </Text>
      </Pressable>
      <RowMenu
        accessibilityLabel={`More for ${song.trackName}`}
        actions={actions}
        ready={menu.ready}
        onPressBeforeReady={menu.mountNow}
      />
      {canReorder ? (
        <Pressable
          onPressIn={drag}
          hitSlop={8}
          style={styles.handle}
          accessibilityLabel={`Drag ${song.trackName}`}
        >
          <AppIcon name="reorder" size={24} color={subtleColor} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
  },
  syncHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  header: {
    gap: 16,
    paddingBottom: 8,
  },
  section: {
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  songsHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: -12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // Over the row's padding too, so a hold anywhere left of the menu drags.
  rowBody: {
    flex: 1,
    alignSelf: "stretch",
    justifyContent: "center",
    gap: 2,
    paddingRight: 4,
    marginVertical: -8,
    paddingVertical: 8,
  },
  handle: {
    width: 36,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  noSongs: {
    textAlign: "center",
    paddingVertical: 24,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
