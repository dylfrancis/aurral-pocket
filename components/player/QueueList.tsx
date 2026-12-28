import { QualityBadge } from "@/components/library/QualityBadge";
import { AppIcon } from "@/components/ui/AppIcon";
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
import { ThemedHost } from "@/components/ui/ThemedHost";
import { Fonts } from "@/constants/theme";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { useQueuePage } from "@/hooks/player/use-queue-page";
import { useSwipeToRemove } from "@/hooks/player/use-swipe-to-remove";
import type { PageHref } from "@/lib/app-navigation";
import { useCanPlayNow } from "@/lib/offline/saved-library";
import {
  clearFromQueue,
  moveInQueue,
  playQueueItem,
  removeFromQueue,
  setAutoplay,
  useControlledAutoplay,
  useQueue,
} from "@/lib/player/player";
import { usePlaybackSettings } from "@/lib/player/playback-settings";
import type { QueueSection } from "@/lib/player/queue-edits";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

const GUTTER = 16;
const REMOVE_WIDTH = 88;
const NONE_REMOVING: ReadonlySet<string> = new Set();
const LIFTED_SHADOW = "0px 4px 12px rgba(0, 0, 0, 0.25)";

/** What plays after the current track, by the heading it's listed under. */
type UpNext = Record<QueueSection, PlayerTrack[]>;

type QueueRow =
  | {
      kind: "track";
      item: PlayerTrack;
      section: QueueSection;
      isNext: boolean;
      lastOfSection: boolean;
    }
  | { kind: "empty" }
  | { kind: "heading"; section: QueueSection; count: number };

/** What plays next, section by section. */
export function QueueList({
  onOpenPage,
}: {
  /** From a tap on the heading that names where the queue came from. */
  onOpenPage: (page: PageHref) => void;
}) {
  const { items, currentId, album } = useQueue();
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
    const kept = playOrder(pending).filter(
      (item) => !removing.has(queueEntryId(item)),
    );
    return sectionsOf(kept);
  }, [draft, upNext, removing]);
  const rows = useMemo(() => rowsOf(shown), [shown]);
  const sourceTitle = album?.albumTitle
    ? `Next from ${album.albumTitle}`
    : "Up Next";
  const sourcePage = useQueuePage(album?.albumTitle ? album : null);
  const hasSourcePage = sourcePage !== null;
  const menuGate = useRowMenuGate();
  // The row actions read the list as last shown, so they stay the same from
  // render to render, and a change re-renders only the rows it touches.
  const latest = useRef({ upNext, shown, sourcePage });
  useLayoutEffect(() => {
    latest.current = { upNext, shown, sourcePage };
  });

  const openSource = useCallback(() => {
    const page = latest.current.sourcePage;
    if (page) onOpenPage(page);
  }, [onOpenPage]);

  const move = useCallback((item: PlayerTrack, next: UpNext) => {
    const edit = ++editCount.current;
    setDraft({ base: latest.current.upNext, upNext: next, edit });
    const order = playOrder(next);
    const after = order[order.indexOf(item) + 1];
    moveInQueue(
      queueEntryId(item),
      after ? queueEntryId(after) : null,
      sectionHolding(next, item),
    )
      .catch(() => {})
      .then(() =>
        setDraft((current) => (current?.edit === edit ? null : current)),
      );
  }, []);

  const playNext = useCallback(
    (item: PlayerTrack) => {
      const rest = without(latest.current.shown, item);
      move(item, { ...rest, added: [item, ...rest.added] });
    },
    [move],
  );

  // To the end of its own section: any further would make it another's.
  const moveToEnd = useCallback(
    (item: PlayerTrack) => {
      const section = sectionHolding(latest.current.shown, item);
      const rest = without(latest.current.shown, item);
      move(item, { ...rest, [section]: [...rest[section], item] });
    },
    [move],
  );

  const hideWhileRemoving = useCallback(
    (
      gone: PlayerTrack[],
      removeByIds: (ids: readonly string[]) => Promise<void>,
    ) => {
      const goneIds = gone.map(queueEntryId);
      setRemoving((ids) => new Set([...ids, ...goneIds]));
      removeByIds(goneIds)
        .catch(() => {})
        .then(() =>
          setRemoving((ids) => {
            const left = new Set(ids);
            goneIds.forEach((id) => left.delete(id));
            return left.size === 0 ? NONE_REMOVING : left;
          }),
        );
    },
    [],
  );

  const remove = useCallback(
    (item: PlayerTrack) => hideWhileRemoving([item], removeFromQueue),
    [hideWhileRemoving],
  );

  // Only songs the listener added: one they went back past is listed there too.
  const clearAdded = useCallback(
    () =>
      hideWhileRemoving(
        latest.current.shown.added.filter((item) => item.added),
        (ids) => clearFromQueue(ids, "added"),
      ),
    [hideWhileRemoving],
  );

  const clearSource = useCallback(
    () =>
      hideWhileRemoving(latest.current.shown.source, (ids) =>
        clearFromQueue(ids, "source"),
      ),
    [hideWhileRemoving],
  );

  const onReorder = useCallback(
    ({ from, to }: ReorderableListReorderEvent) => {
      const row = rows[from];
      if (row?.kind !== "track") return;
      move(row.item, upNextAfterDrag(rows, from, to));
    },
    [move, rows],
  );

  const renderRow = useCallback(
    ({ item: row }: ListRenderItemInfo<QueueRow>) => {
      if (row.kind === "empty") return <QueueEmptyRow />;
      if (row.kind === "heading") {
        if (row.section === "autoplay") return <AutoplayHeading />;
        return row.section === "added" ? (
          <SongsHeading
            title="Your Queue"
            count={row.count}
            onClear={clearAdded}
            isTop
          />
        ) : (
          <SongsHeading
            title={sourceTitle}
            count={row.count}
            onOpen={hasSourcePage ? openSource : undefined}
            onClear={clearSource}
          />
        );
      }
      return (
        <QueueTrackRow
          item={row.item}
          section={row.section}
          isNext={row.isNext}
          lastOfSection={row.lastOfSection}
          menuGate={menuGate}
          onPlayNext={playNext}
          onMoveToEnd={moveToEnd}
          onRemove={remove}
        />
      );
    },
    [
      menuGate,
      sourceTitle,
      hasSourcePage,
      openSource,
      playNext,
      moveToEnd,
      remove,
      clearAdded,
      clearSource,
    ],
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
      {/* With songs added, the headings are rows and scroll with their
          songs. */}
      {shown.added.length === 0 && (
        <SongsHeading
          title={sourceTitle}
          count={shown.source.length}
          onOpen={hasSourcePage ? openSource : undefined}
          onClear={clearSource}
          isTop
        />
      )}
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
  return sectionsOf(currentIndex < 0 ? [] : items.slice(currentIndex + 1));
}

/**
 * The listener's own queue runs through the last song they added. Going back a
 * track puts that track ahead of them, and the list keeps to the play order.
 */
function sectionsOf(following: PlayerTrack[]): UpNext {
  const addedEnd = following.findLastIndex((item) => item.added) + 1;
  const rest = following.slice(addedEnd);
  return {
    added: following.slice(0, addedEnd),
    source: rest.filter((item) => !item.autoplay),
    autoplay: rest.filter((item) => item.autoplay),
  };
}

function playOrder({ added, source, autoplay }: UpNext): PlayerTrack[] {
  return [...added, ...source, ...autoplay];
}

function sectionHolding(upNext: UpNext, item: PlayerTrack): QueueSection {
  if (upNext.added.includes(item)) return "added";
  return upNext.autoplay.includes(item) ? "autoplay" : "source";
}

function without(upNext: UpNext, item: PlayerTrack): UpNext {
  const others = (list: PlayerTrack[]) => list.filter((one) => one !== item);
  return {
    added: others(upNext.added),
    source: others(upNext.source),
    autoplay: others(upNext.autoplay),
  };
}

function rowsOf(upNext: UpNext): QueueRow[] {
  const [firstTrack] = playOrder(upNext);
  const heading = (section: QueueSection): QueueRow => ({
    kind: "heading",
    section,
    count: upNext[section].length,
  });
  const tracks = (section: QueueSection): QueueRow[] =>
    upNext[section].map((item, index, list) => ({
      kind: "track",
      item,
      section,
      isNext: item === firstTrack,
      lastOfSection: index === list.length - 1,
    }));
  const { added, source } = upNext;
  return [
    ...(added.length > 0 ? [heading("added"), ...tracks("added")] : []),
    // With nothing added, its heading is above the list.
    ...(added.length > 0 && source.length > 0 ? [heading("source")] : []),
    ...tracks("source"),
    ...(added.length + source.length === 0 ? [{ kind: "empty" } as const] : []),
    heading("autoplay"),
    ...tracks("autoplay"),
  ];
}

/**
 * A dragged song joins the section it lands in. Below an Autoplay heading with
 * no songs it stays the listener's: turning Autoplay off would take it away.
 */
function upNextAfterDrag(rows: QueueRow[], from: number, to: number): UpNext {
  const hasAutoplay = rows.some(
    (row) => row.kind === "track" && row.section === "autoplay",
  );
  const next: UpNext = { added: [], source: [], autoplay: [] };
  let section: QueueSection =
    rows[0].kind === "heading" && rows[0].section === "added"
      ? "added"
      : "source";
  for (const row of reorderItems(rows, from, to)) {
    if (row.kind === "track") next[section].push(row.item);
    else if (
      row.kind === "heading" &&
      (row.section !== "autoplay" || hasAutoplay)
    ) {
      section = row.section;
    }
  }
  return next;
}

function queueRowKey(row: QueueRow): string {
  if (row.kind === "track") return queueEntryId(row.item);
  return row.kind === "heading" ? `heading-${row.section}` : row.kind;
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

/** A long title is cut short, never the count. */
function SongsHeading({
  title,
  count,
  onOpen,
  onClear,
  isTop = false,
}: {
  title: string;
  count: number;
  /** Opens the page the heading names. Omitted, the heading is plain text. */
  onOpen?: () => void;
  onClear: () => void;
  isTop?: boolean;
}) {
  const colors = usePlayerColors();
  const textStyle = [styles.queueHeadingText, { color: colors.text }];
  const label =
    count > 0 ? `${title}, ${count} ${count === 1 ? "song" : "songs"}` : title;
  const words = (
    <>
      <Text
        variant="subtitle"
        numberOfLines={1}
        style={[textStyle, styles.headingName]}
      >
        {title}
      </Text>
      {count > 0 && (
        <Text variant="subtitle" style={textStyle}>
          {`(${count})`}
        </Text>
      )}
    </>
  );
  return (
    <View style={[styles.headingRow, isTop && styles.topHeading]}>
      {onOpen ? (
        <Pressable
          onPress={onOpen}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={({ pressed }) => [
            styles.headingTitle,
            pressed && styles.pressed,
          ]}
        >
          {words}
          <AppIcon name="chevronForward" size={18} color={colors.subtle} />
        </Pressable>
      ) : (
        <View style={styles.headingTitle} accessible accessibilityLabel={label}>
          {words}
        </View>
      )}
      {count > 0 && (
        <Pressable
          onPress={onClear}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${title}`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text variant="body" style={[Fonts.medium, { color: colors.subtle }]}>
            Clear
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * The same setting as in Settings › Playback and Storage, or the controlled
 * player's own.
 */
function AutoplayHeading() {
  const colors = usePlayerColors();
  const { autoplay: here } = usePlaybackSettings();
  const autoplay = useControlledAutoplay() ?? here;
  return (
    <View style={styles.headingRow}>
      <Text
        variant="subtitle"
        style={[styles.queueHeadingText, { color: colors.text }]}
      >
        Autoplay
      </Text>
      <ThemedHost matchContents>
        <SettingsSwitch
          value={autoplay}
          accessibilityLabel="Autoplay"
          onChange={(next) => void setAutoplay(next)}
        />
      </ThemedHost>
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
  section,
  isNext,
  lastOfSection,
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
      // Already next. An Autoplay song still moves up into Your Queue.
      disabled: isNext && section !== "autoplay",
      onPress: () => onPlayNext(item),
    },
    {
      key: "end",
      label: "Move to End",
      icon: "moveToBottom",
      disabled: lastOfSection,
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
          {!item.isPreview && <QualityBadge track={item} />}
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
  queueHeadingText: {
    ...Fonts.semiBold,
    fontSize: 18,
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: GUTTER,
    marginTop: 20,
    marginBottom: 8,
  },
  topHeading: {
    marginTop: 0,
  },
  headingTitle: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  headingName: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.7,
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
