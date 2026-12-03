import { AppIcon } from "@/components/ui/AppIcon";
import { Host } from "@expo/ui";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  usePanGesture,
  type PanGesture,
} from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import ReorderableList, {
  reorderItems,
  useIsActive,
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from "react-native-reorderable-list";
import {
  playerTrackSong,
  SongMarks,
  songMarksLabel,
  useSongMarks,
} from "@/components/library/SongMarks";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { usePlayerColors } from "@/components/player/player-colors";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import {
  feelDragIndexChange,
  feelDragStart,
} from "@/components/ui/drag-haptics";
import { RowMenu } from "@/components/ui/RowMenu";
import {
  LIST_WINDOW,
  useRowMenuGate,
  useRowMenuReady,
  type RowMenuGate,
} from "@/components/ui/row-menu-gate";
import type { RowMenuAction } from "@/components/ui/row-menu";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { useSwipeToRemove } from "@/hooks/player/use-swipe-to-remove";
import { useCanPlayNow } from "@/lib/offline/saved-library";
import {
  moveInQueue,
  playQueueItem,
  removeFromQueue,
  useQueue,
} from "@/lib/player/player";
import {
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

const GUTTER = 16;
const QUEUE_HEADING_TEXT = { ...Fonts.semiBold, fontSize: 18 };
const REMOVE_WIDTH = 88;
const NONE_REMOVING: ReadonlySet<string> = new Set();
const LIFTED_SHADOW = "0px 4px 12px rgba(0, 0, 0, 0.25)";

type UpNext = { queued: PlayerTrack[]; autoplayed: PlayerTrack[] };

type QueueRow =
  | {
      kind: "track";
      item: PlayerTrack;
      underAutoplay: boolean;
      firstOfSide: boolean;
      lastOfSide: boolean;
    }
  | { kind: "empty" }
  | { kind: "autoplay" };

/** Up Next under its heading, with Autoplay's tracks under theirs. */
export function QueueList() {
  const colors = usePlayerColors();
  const { items, currentId } = useQueue();
  const upNext = useMemo(() => upNextOf(items, currentId), [items, currentId]);
  // A move shows at once, until the player has made it; without this the list
  // would spring back to where the song was. Any change to the queue under it
  // first, such as the next track starting, shows the player's order instead.
  const [draft, setDraft] = useState<{
    base: UpNext;
    upNext: UpNext;
    edit: number;
  } | null>(null);
  const editCount = useRef(0);
  // Queue ids hidden until the player has dropped them.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(NONE_REMOVING);
  const shown = useMemo(() => {
    const pending = draft?.base === upNext ? draft.upNext : upNext;
    if (removing.size === 0) return pending;
    const kept = (item: PlayerTrack) => !removing.has(queueEntryId(item));
    return {
      queued: pending.queued.filter(kept),
      autoplayed: pending.autoplayed.filter(kept),
    };
  }, [draft, upNext, removing]);
  const rows = useMemo(() => rowsOf(shown), [shown]);
  const upNextCount = shown.queued.length;
  const menuGate = useRowMenuGate();
  // The row actions read the list as last shown, so they stay the same from
  // render to render, and a change re-renders only the rows it touches.
  const latest = useRef({ upNext, shown });
  useLayoutEffect(() => {
    latest.current = { upNext, shown };
  });

  const move = useCallback((next: UpNext, item: PlayerTrack) => {
    const edit = ++editCount.current;
    setDraft({ base: latest.current.upNext, upNext: next, edit });
    const order = [...next.queued, ...next.autoplayed];
    const after = order[order.indexOf(item) + 1];
    moveInQueue(
      queueEntryId(item),
      after ? queueEntryId(after) : null,
      next.autoplayed.includes(item),
    )
      .catch(() => {})
      .then(() =>
        setDraft((current) => (current?.edit === edit ? null : current)),
      );
  }, []);

  const playNext = useCallback(
    (item: PlayerTrack) => {
      const { queued, autoplayed } = latest.current.shown;
      move(
        {
          queued: [item, ...without(queued, item)],
          autoplayed: without(autoplayed, item),
        },
        item,
      );
    },
    [move],
  );

  // To the end of its own side: past Autoplay's would make it one of theirs.
  const moveToEnd = useCallback(
    (item: PlayerTrack) => {
      const { queued, autoplayed } = latest.current.shown;
      move(
        autoplayed.includes(item)
          ? { queued, autoplayed: [...without(autoplayed, item), item] }
          : { queued: [...without(queued, item), item], autoplayed },
        item,
      );
    },
    [move],
  );

  const remove = useCallback((item: PlayerTrack) => {
    const id = queueEntryId(item);
    setRemoving((ids) => new Set(ids).add(id));
    removeFromQueue([id])
      .catch(() => {})
      .then(() =>
        setRemoving((ids) => {
          const left = new Set(ids);
          left.delete(id);
          return left.size === 0 ? NONE_REMOVING : left;
        }),
      );
  }, []);

  const onReorder = useCallback(
    ({ from, to }: ReorderableListReorderEvent) => {
      const row = rows[from];
      if (row?.kind !== "track") return;
      move(upNextAfterDrag(rows, from, to), row.item);
    },
    [move, rows],
  );

  const renderRow = useCallback(
    ({ item: row }: ListRenderItemInfo<QueueRow>) => {
      if (row.kind === "autoplay") return <AutoplayHeading />;
      if (row.kind === "empty") return <QueueEmptyRow />;
      return (
        <QueueTrackRow
          item={row.item}
          underAutoplay={row.underAutoplay}
          firstOfSide={row.firstOfSide}
          lastOfSide={row.lastOfSide}
          menuGate={menuGate}
          onPlayNext={playNext}
          onMoveToEnd={moveToEnd}
          onRemove={remove}
        />
      );
    },
    [menuGate, playNext, moveToEnd, remove],
  );

  // A sideways swipe on a row is the row's, to remove it, so the list's own
  // pan starts only on a move up or down. The list chains the older builder's
  // calls on this gesture, though its types name gesture-handler 3's newer
  // PanGesture.
  const panGesture = useMemo(
    () => Gesture.Pan().activeOffsetY([-10, 10]) as unknown as PanGesture,
    [],
  );

  return (
    <>
      <Text
        variant="subtitle"
        style={[styles.queueHeading, { color: colors.text }]}
        accessibilityLabel={
          upNextCount > 0
            ? `Up Next, ${upNextCount} ${upNextCount === 1 ? "song" : "songs"}`
            : undefined
        }
      >
        {/* An empty list says so in its own row. */}
        {upNextCount > 0 ? `Up Next (${upNextCount})` : "Up Next"}
      </Text>
      {/* A core FlatList underneath, not FlashList: FlashList v2 sizes
          itself against a container still settling and leaves a gap above
          the first row until the first scroll. */}
      <ReorderableList
        {...LIST_WINDOW}
        data={rows}
        renderItem={renderRow}
        keyExtractor={queueRowKey}
        onViewableItemsChanged={menuGate.onViewableItemsChanged}
        viewabilityConfig={menuGate.viewabilityConfig}
        onReorder={onReorder}
        onDragStart={feelDragStart}
        onIndexChange={feelDragIndexChange}
        panGesture={panGesture}
        shouldUpdateActiveItem
        style={styles.queueList}
        contentContainerStyle={styles.queueContent}
      />
    </>
  );
}

function upNextOf(items: PlayerTrack[], currentId: string | null): UpNext {
  // A missing match means the engine is on an item the facade did not
  // queue; an empty list beats presenting the whole queue as "up next".
  const currentIndex = items.findIndex(
    (item) => queueEntryId(item) === currentId,
  );
  const following = currentIndex < 0 ? [] : items.slice(currentIndex + 1);
  return {
    queued: following.filter((item) => !item.autoplay),
    autoplayed: following.filter((item) => item.autoplay),
  };
}

function rowsOf({ queued, autoplayed }: UpNext): QueueRow[] {
  const rows = (list: PlayerTrack[], underAutoplay: boolean): QueueRow[] =>
    list.map((item, index) => ({
      kind: "track",
      item,
      underAutoplay,
      firstOfSide: index === 0,
      lastOfSide: index === list.length - 1,
    }));
  return [
    ...(queued.length > 0 ? rows(queued, false) : [{ kind: "empty" } as const]),
    { kind: "autoplay" } as const,
    ...rows(autoplayed, true),
  ];
}

/**
 * After a drag, a song is on the side of the Autoplay heading it landed on.
 * With nothing of Autoplay's below the heading, as in a station or with
 * Autoplay off, there's no side to join, and the song stays the listener's:
 * as Autoplay's, turning Autoplay off would take it away.
 */
function upNextAfterDrag(rows: QueueRow[], from: number, to: number): UpNext {
  const moved = reorderItems(rows, from, to);
  const tracks = (part: QueueRow[]) =>
    part.flatMap((row) => (row.kind === "track" ? [row.item] : []));
  if (!rows.some((row) => row.kind === "track" && row.underAutoplay)) {
    return { queued: tracks(moved), autoplayed: [] };
  }
  const heading = moved.findIndex((row) => row.kind === "autoplay");
  return {
    queued: tracks(moved.slice(0, heading)),
    autoplayed: tracks(moved.slice(heading + 1)),
  };
}

function without(list: PlayerTrack[], item: PlayerTrack): PlayerTrack[] {
  return list.filter((other) => other !== item);
}

function queueRowKey(row: QueueRow): string {
  return row.kind === "track" ? queueEntryId(row.item) : row.kind;
}

function QueueEmptyRow() {
  const colors = usePlayerColors();
  return (
    <Text
      variant="caption"
      style={[styles.upNextEmpty, { color: colors.subtle }]}
    >
      Nothing up next.
    </Text>
  );
}

/** The same setting as in Settings › Playback and Storage. */
function AutoplayHeading() {
  const colors = usePlayerColors();
  const { autoplay } = usePlaybackSettings();
  return (
    <View style={styles.autoplayHeading}>
      <Text
        variant="subtitle"
        style={[styles.queueHeadingText, { color: colors.text }]}
      >
        Autoplay
      </Text>
      <Host matchContents ignoreSafeArea="all">
        <SettingsSwitch
          value={autoplay}
          accessibilityLabel="Autoplay"
          onChange={(next) => setPlaybackSettings({ autoplay: next })}
        />
      </Host>
    </View>
  );
}

type QueueTrackRowProps = Omit<Extract<QueueRow, { kind: "track" }>, "kind"> & {
  menuGate: RowMenuGate;
  onPlayNext: (item: PlayerTrack) => void;
  onMoveToEnd: (item: PlayerTrack) => void;
  onRemove: (item: PlayerTrack) => void;
};

const QueueTrackRow = memo(function QueueTrackRow({
  item,
  underAutoplay,
  firstOfSide,
  lastOfSide,
  menuGate,
  onPlayNext,
  onMoveToEnd,
  onRemove,
}: QueueTrackRowProps) {
  const colors = usePlayerColors();
  const drag = useReorderableDrag();
  // Under the row's list key, which is how the list reports it on screen.
  const menu = useRowMenuReady(menuGate, queueEntryId(item));
  const lifted = useIsActive();
  const removeThis = useCallback(() => onRemove(item), [onRemove, item]);
  // A held row drifting sideways is still being dragged.
  const swipe = useSwipeToRemove(removeThis, {
    actionWidth: REMOVE_WIDTH,
    enabled: !lifted,
  });
  const swipePan = usePanGesture(swipe.panConfig);
  const { open, close } = swipe;
  // Offline, a track the phone hasn't saved is passed over, so it shows as
  // unavailable rather than as next.
  const unavailable = !useCanPlayNow(item.id);
  const song = useMemo(() => playerTrackSong(item), [item]);
  const marks = useSongMarks(song, item.id);

  const actions: RowMenuAction[] = [
    {
      key: "next",
      label: "Play Next",
      icon: "playNext",
      // Already next. An Autoplay song still moves up into Up Next.
      disabled: firstOfSide && !underAutoplay,
      onPress: () => onPlayNext(item),
    },
    {
      key: "end",
      label: "Move to End",
      icon: "moveToBottom",
      disabled: lastOfSide,
      onPress: () => onMoveToEnd(item),
    },
    {
      key: "remove",
      label: "Remove from Queue",
      icon: "removeFromList",
      destructive: true,
      separatorBefore: true,
      onPress: swipe.removeInPlace,
    },
  ];

  return (
    <GestureDetector gesture={swipePan}>
      {/* Clipped, so a row sliding off stays in its own place; not while
          it's held, so its shadow shows. */}
      <Animated.View
        onLayout={swipe.onLayout}
        style={[!lifted && styles.swipeClip, swipe.rowStyle]}
      >
        <RemoveAction fillStyle={swipe.fillStyle} onPress={swipe.remove} />
        {/* Its parts are separate buttons, so VoiceOver and TalkBack reach
            the menu and the handle as well as the song. */}
        <Animated.View
          style={[
            styles.upNextRow,
            { borderBottomColor: colors.separator },
            lifted && {
              backgroundColor: colors.background,
              boxShadow: LIFTED_SHADOW,
            },
            swipe.contentStyle,
          ]}
        >
          <Pressable
            onPress={() => {
              if (open) close();
              else if (unavailable) toastNotSaved();
              else void playQueueItem(queueEntryId(item));
            }}
            onLongPress={open ? close : drag}
            delayLongPress={200}
            accessibilityRole="button"
            accessibilityLabel={`Play ${item.title} by ${item.artist}${songMarksLabel(marks)}`}
            accessibilityState={{ disabled: unavailable }}
            style={({ pressed }) => [
              styles.upNextPlay,
              { opacity: unavailable ? 0.4 : pressed ? 0.7 : 1 },
            ]}
          >
            <PlayerArtwork
              url={item.artwork}
              coverPath={item.coverPath}
              size={44}
              borderRadius={6}
            />
            <View style={styles.upNextMeta}>
              <Text
                variant="body"
                numberOfLines={1}
                style={[Fonts.medium, { color: colors.text }]}
              >
                {item.title}
              </Text>
              <View style={styles.captionLine}>
                <SongMarks
                  {...marks}
                  heartColor={colors.brand}
                  savedColor={colors.subtle}
                  decorative
                />
                <Text
                  variant="caption"
                  numberOfLines={1}
                  style={[styles.caption, { color: colors.subtle }]}
                >
                  {item.artist}
                </Text>
              </View>
            </View>
          </Pressable>
          <RowMenu
            accessibilityLabel={`More for ${item.title}`}
            actions={actions}
            triggerColor={colors.subtle}
            ready={menu.ready}
            onPressBeforeReady={menu.mountNow}
          />
          <Pressable
            onPressIn={open ? close : drag}
            hitSlop={8}
            style={styles.handle}
            accessibilityLabel={`Drag ${item.title}`}
          >
            <AppIcon name="reorder" size={24} color={colors.subtle} />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

/**
 * Fills only what the row has slid off, so none of it shows over the tint.
 * Screen readers get the ⋯ menu's Remove from Queue instead.
 */
function RemoveAction({
  fillStyle,
  onPress,
}: {
  fillStyle: ReturnType<typeof useSwipeToRemove>["fillStyle"];
  onPress: () => void;
}) {
  const colors = usePlayerColors();
  return (
    <Animated.View
      style={[
        styles.removeFill,
        { backgroundColor: colors.destructive },
        fillStyle,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Pressable onPress={onPress} style={styles.removePress}>
        <Text
          variant="body"
          style={[Fonts.semiBold, { color: colors.destructiveText }]}
        >
          Remove
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  queueHeading: {
    ...QUEUE_HEADING_TEXT,
    paddingHorizontal: GUTTER,
    marginBottom: 8,
  },
  queueHeadingText: QUEUE_HEADING_TEXT,
  autoplayHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: GUTTER,
    marginTop: 20,
    marginBottom: 8,
  },
  queueList: {
    flex: 1,
  },
  queueContent: {
    paddingBottom: 8,
  },
  // The handle's icon sits a gutter in from the edge.
  upNextRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: GUTTER,
    paddingRight: GUTTER - 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  upNextPlay: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  upNextMeta: {
    flex: 1,
    gap: 2,
  },
  captionLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  caption: {
    flexShrink: 1,
  },
  handle: {
    width: 36,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  swipeClip: {
    overflow: "hidden",
  },
  removeFill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    overflow: "hidden",
  },
  removePress: {
    width: REMOVE_WIDTH,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  upNextEmpty: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
  },
});
