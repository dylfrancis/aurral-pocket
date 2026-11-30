import { Host } from "@expo/ui";
import { useCallback, useMemo } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { usePlayerColors } from "@/components/player/player-colors";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { toastNotSaved } from "@/hooks/offline/toast-not-saved";
import { useCanPlayNow } from "@/lib/offline/saved-library";
import { playQueueItem, useQueue } from "@/lib/player/player";
import {
  setPlaybackSettings,
  usePlaybackSettings,
} from "@/lib/player/playback-settings";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

const GUTTER = 16;
const QUEUE_HEADING_TEXT = { ...Fonts.semiBold, fontSize: 18 };

/** The queue panel's list: the listener's tracks, then Autoplay's. */
type QueueRow =
  | { kind: "track"; item: PlayerTrack }
  | { kind: "empty" }
  | { kind: "autoplay" };

/** Up Next under its heading, with Autoplay's tracks under theirs. */
export function QueueList() {
  const colors = usePlayerColors();
  const { items, currentId } = useQueue();
  // A missing match means the engine is on an item the facade did not
  // queue; an empty list beats presenting the whole queue as "up next".
  const currentIndex = items.findIndex((it) => queueEntryId(it) === currentId);
  const { queueRows, upNextCount } = useMemo(() => {
    const upNext = currentIndex < 0 ? [] : items.slice(currentIndex + 1);
    const queued = upNext.filter((item) => !item.autoplay);
    const autoplayed = upNext.filter((item) => item.autoplay);
    const row = (item: PlayerTrack): QueueRow => ({ kind: "track", item });
    return {
      queueRows: [
        ...(queued.length > 0 ? queued.map(row) : [{ kind: "empty" } as const]),
        { kind: "autoplay" } as const,
        ...autoplayed.map(row),
      ],
      // Autoplay's tracks sit under their own heading, so Up Next leaves them out.
      upNextCount: queued.length,
    };
  }, [items, currentIndex]);

  const renderQueueRow = useCallback(({ item: row }: { item: QueueRow }) => {
    if (row.kind === "track") return <UpNextRow item={row.item} />;
    if (row.kind === "autoplay") return <AutoplayHeading />;
    return <QueueEmptyRow />;
  }, []);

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
      {/* A core FlatList, not FlashList: FlashList v2 sizes itself
          against a container still settling and leaves a gap above
          the first row until the first scroll. */}
      <FlatList
        data={queueRows}
        renderItem={renderQueueRow}
        keyExtractor={queueRowKey}
        style={styles.queueList}
        contentContainerStyle={styles.queueContent}
      />
    </>
  );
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

function UpNextRow({ item }: { item: PlayerTrack }) {
  const colors = usePlayerColors();
  // Offline, a track the phone hasn't saved is passed over, so it shows as
  // unavailable rather than as next.
  const unavailable = !useCanPlayNow(item.id);
  return (
    <Pressable
      onPress={() =>
        unavailable ? toastNotSaved() : void playQueueItem(queueEntryId(item))
      }
      accessibilityRole="button"
      accessibilityLabel={`Play ${item.title} by ${item.artist}`}
      accessibilityState={{ disabled: unavailable }}
      style={({ pressed }) => [
        styles.upNextRow,
        {
          borderBottomColor: colors.separator,
          opacity: unavailable ? 0.4 : pressed ? 0.7 : 1,
        },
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
  upNextRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: GUTTER,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  upNextMeta: {
    flex: 1,
    gap: 2,
  },
  upNextEmpty: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
  },
});
