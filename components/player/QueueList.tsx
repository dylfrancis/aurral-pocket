import PlaylistPlay from "@expo/material-symbols/playlist_play.xml";
import PlaylistRemove from "@expo/material-symbols/playlist_remove.xml";
import VerticalAlignBottom from "@expo/material-symbols/vertical_align_bottom.xml";
import { Ionicons } from "@expo/vector-icons";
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
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { usePlayerColors } from "@/components/player/player-colors";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import {
  feelDragIndexChange,
  feelDragStart,
} from "@/components/ui/drag-haptics";
import { RowMenu } from "@/components/ui/RowMenu";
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

/** What follows the current track: the listener's own, then Autoplay's. */
type Sections = { queued: PlayerTrack[]; autoplayed: PlayerTrack[] };

/** The queue panel's list: the listener's tracks, then Autoplay's. */
type QueueRow =
  | {
      kind: "track";
      item: PlayerTrack;
      /** Under the Autoplay heading. */
      autoplay: boolean;
      /** First and last within its own section. */
      first: boolean;
      last: boolean;
    }
  | { kind: "empty" }
  | { kind: "autoplay" };

/**
 * Up Next under its heading, with Autoplay's tracks under theirs. A song can
 * be dragged, moved from its ⋯ menu, or swiped away; one dragged across the
 * Autoplay heading joins the side it lands on.
 */
export function QueueList() {
  const colors = usePlayerColors();
  const { items, currentId } = useQueue();
  const sections = useMemo(
    () => sectionsOf(items, currentId),
    [items, currentId],
  );
  // A move shows at once, until the player has made it; without this the list
  // would spring back to where the song was. Any change to the queue under it
  // first, such as the next track starting, shows the player's order instead.
  const [draft, setDraft] = useState<{
    base: Sections;
    sections: Sections;
    edit: number;
  } | null>(null);
  const edits = useRef(0);
  // Songs on their way out, by queue id: hidden until the player drops them.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(NONE_REMOVING);
  const shown = useMemo(() => {
    const pending = draft?.base === sections ? draft.sections : sections;
    if (removing.size === 0) return pending;
    const kept = (item: PlayerTrack) => !removing.has(queueEntryId(item));
    return {
      queued: pending.queued.filter(kept),
      autoplayed: pending.autoplayed.filter(kept),
    };
  }, [draft, sections, removing]);
  const rows = useMemo(() => rowsOf(shown), [shown]);
  const upNextCount = shown.queued.length;
  // The row actions read the list as last shown, so they stay the same from
  // render to render, and a change re-renders only the rows it touches.
  const latest = useRef({ sections, shown });
  useLayoutEffect(() => {
    latest.current = { sections, shown };
  });

  const move = useCallback((next: Sections, item: PlayerTrack) => {
    const edit = ++edits.current;
    setDraft({ base: latest.current.sections, sections: next, edit });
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
      move(sectionsAfterDrag(rows, from, to), row.item);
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
          autoplay={row.autoplay}
          first={row.first}
          last={row.last}
          onPlayNext={playNext}
          onMoveToEnd={moveToEnd}
          onRemove={remove}
        />
      );
    },
    [playNext, moveToEnd, remove],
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
        data={rows}
        renderItem={renderRow}
        keyExtractor={queueRowKey}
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

function sectionsOf(items: PlayerTrack[], currentId: string | null): Sections {
  // A missing match means the engine is on an item the facade did not
  // queue; an empty list beats presenting the whole queue as "up next".
  const currentIndex = items.findIndex(
    (item) => queueEntryId(item) === currentId,
  );
  const upNext = currentIndex < 0 ? [] : items.slice(currentIndex + 1);
  return {
    queued: upNext.filter((item) => !item.autoplay),
    autoplayed: upNext.filter((item) => item.autoplay),
  };
}

function rowsOf({ queued, autoplayed }: Sections): QueueRow[] {
  const rows = (list: PlayerTrack[], autoplay: boolean): QueueRow[] =>
    list.map((item, index) => ({
      kind: "track",
      item,
      autoplay,
      first: index === 0,
      last: index === list.length - 1,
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
function sectionsAfterDrag(
  rows: QueueRow[],
  from: number,
  to: number,
): Sections {
  const moved = reorderItems(rows, from, to);
  const tracks = (part: QueueRow[]) =>
    part.flatMap((row) => (row.kind === "track" ? [row.item] : []));
  if (!rows.some((row) => row.kind === "track" && row.autoplay)) {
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
  onPlayNext: (item: PlayerTrack) => void;
  onMoveToEnd: (item: PlayerTrack) => void;
  onRemove: (item: PlayerTrack) => void;
};

const QueueTrackRow = memo(function QueueTrackRow({
  item,
  autoplay,
  first,
  last,
  onPlayNext,
  onMoveToEnd,
  onRemove,
}: QueueTrackRowProps) {
  const colors = usePlayerColors();
  const drag = useReorderableDrag();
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

  const actions: RowMenuAction[] = [
    {
      key: "next",
      label: "Play Next",
      systemImage: "text.line.first.and.arrowtriangle.forward",
      icon: PlaylistPlay,
      // Already next. An Autoplay song still moves up into Up Next.
      disabled: first && !autoplay,
      onPress: () => onPlayNext(item),
    },
    {
      key: "end",
      label: "Move to End",
      systemImage: "text.line.last.and.arrowtriangle.forward",
      icon: VerticalAlignBottom,
      disabled: last,
      onPress: () => onMoveToEnd(item),
    },
    {
      key: "remove",
      label: "Remove from Queue",
      systemImage: "minus.circle",
      icon: PlaylistRemove,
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
            accessibilityLabel={`Play ${item.title} by ${item.artist}`}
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
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color: colors.subtle }}
              >
                {item.artist}
              </Text>
            </View>
          </Pressable>
          <RowMenu
            accessibilityLabel={`More for ${item.title}`}
            actions={actions}
            triggerColor={colors.subtle}
          />
          <Pressable
            onPressIn={open ? close : drag}
            hitSlop={8}
            style={styles.handle}
            accessibilityLabel={`Drag ${item.title}`}
          >
            <Ionicons name="reorder-three" size={24} color={colors.subtle} />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

/**
 * The red Remove a left swipe uncovers. It fills only what the row has moved
 * off, so none of it shows over the tint behind the list, and its label rides
 * the row's edge. The ⋯ menu's Remove from Queue is the one screen readers get.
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
