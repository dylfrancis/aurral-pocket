import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { NewPlaylistSheet } from "@/components/flow/NewPlaylistSheet";
import {
  AppSheet,
  AppSheetScrollView,
  useSheet,
} from "@/components/ui/AppSheet";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/Button";
import { MEDIA_ROW_PADDING, MediaRow } from "@/components/ui/MediaRow";
import { SearchField } from "@/components/ui/SearchField";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { useDebouncedValue } from "@/hooks/search/use-debounced-value";
import { useColors } from "@/hooks/use-colors";
import { bridgeSongs, searchBridgeSongs } from "@/lib/api/explore";
import { notifyDone, notifyError } from "@/lib/feedback";
import { formatListLength, trackTotal } from "@/lib/flow-format";
import { queueTracksToPlayerTracks } from "@/lib/player/track-item";
import { discoverKeys } from "@/lib/query-keys";
import type { SharedPlaylistTrack } from "@/lib/types/flow";
import type { LibraryQueueTrack } from "@/lib/types/library";

type End = "start" | "end";

const END_LABEL: Record<End, string> = {
  start: "Start With",
  end: "End With",
};

function SongRow({
  song,
  trailing,
  onPress,
}: {
  song: LibraryQueueTrack;
  trailing?: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <MediaRow
      imageType="album"
      coverUrl={song.artworkUrl ?? undefined}
      title={song.title}
      subtitle={song.artist}
      trailing={trailing}
      showChevron={false}
      onPress={onPress}
    />
  );
}

/** Room the sheet keeps above its content: the gap under the status bar and its own top padding. */
const SHEET_TOP_ROOM = 48;
/** A search's results list, when the keyboard is down. */
const RESULTS_SHARE = 0.5;

function SheetHeader({
  title,
  trailing,
}: {
  title: string;
  trailing?: ReactNode;
}) {
  return (
    <View style={styles.titleRow}>
      <Text variant="title" numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {trailing}
    </View>
  );
}

function ChooseRow({ end, onPress }: { end: End; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Choose a song to ${end} with`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chooseRow,
        { borderBottomColor: colors.separator, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={[styles.chooseArt, { backgroundColor: colors.surfaceMid }]}>
        <AppIcon name="add" size={24} color={colors.brand} />
      </View>
      <Text variant="body" style={[styles.chooseText, { color: colors.brand }]}>
        Choose a Song
      </Text>
    </Pressable>
  );
}

function SongSearch({
  end,
  other,
  onChoose,
  onCancel,
}: {
  end: End;
  other: LibraryQueueTrack | null;
  onChoose: (song: LibraryQueueTrack) => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const [text, setText] = useState("");
  const query = useDebouncedValue(text.trim(), 200);
  const results = useQuery({
    queryKey: discoverKeys.bridgeSongs(query),
    queryFn: () => searchBridgeSongs(query),
    retry: false,
  });
  const songs = (results.data ?? []).filter((song) => song.id !== other?.id);
  const pending = text.trim() !== query || results.isPending;

  // The sheet fits its content, so a list taller than the room above the
  // keyboard pushes the title and the field off the top.
  const { height: windowHeight } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) =>
    state.isVisible ? state.height : 0,
  );
  const [headerHeight, setHeaderHeight] = useState(0);
  const listHeight = Math.min(
    windowHeight * RESULTS_SHARE,
    windowHeight - keyboard - top - headerHeight - SHEET_TOP_ROOM,
  );

  let list;
  if (pending) {
    list = <ActivityIndicator style={styles.status} color={colors.subtle} />;
  } else if (results.isError) {
    list = (
      <Text variant="caption" style={styles.status}>
        Couldn’t load songs
      </Text>
    );
  } else if (songs.length === 0) {
    list = (
      <Text variant="caption" style={styles.status}>
        No analyzed songs match
      </Text>
    );
  } else {
    list = songs.map((song) => (
      <SongRow key={song.id} song={song} onPress={() => onChoose(song)} />
    ));
  }

  return (
    <>
      <View
        onLayout={({ nativeEvent }) =>
          setHeaderHeight(nativeEvent.layout.height)
        }
      >
        <SheetHeader
          title={END_LABEL[end]}
          trailing={
            <Button variant="inline" title="Cancel" onPress={onCancel} />
          }
        />
        <SearchField
          placeholder="Search your Library"
          onChangeText={setText}
          showsCancelButton={false}
          onSubmit={() => {
            if (!pending && songs[0]) onChoose(songs[0]);
          }}
        />
      </View>
      <AppSheetScrollView
        style={{ height: Math.max(listHeight, 120) }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {list}
      </AppSheetScrollView>
    </>
  );
}

const sharedTrack = (song: LibraryQueueTrack): SharedPlaylistTrack => ({
  artistName: song.artist,
  trackName: song.title,
  albumName: song.album || null,
  artistMbid: song.artistMbid,
  albumMbid: song.albumMbid,
  trackMbid: song.trackMbid,
  durationMs: song.durationMs,
});

/**
 * Pick a song to start with and one to end with; Aurral fills three songs
 * that lead from one to the other. Mounts only while open.
 */
export function BridgeSongsSheet({ onDismiss }: { onDismiss: () => void }) {
  const colors = useColors();
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const startQueue = useStartQueue();
  const canSave = useHasPermission()("accessPlaylists");
  const [start, setStart] = useState<LibraryQueueTrack | null>(null);
  const [end, setEnd] = useState<LibraryQueueTrack | null>(null);
  const [editing, setEditing] = useState<End | null>(null);
  const [naming, setNaming] = useState(false);
  const mix = useMutation({ mutationFn: bridgeSongs, retry: false });
  const tracks = mix.data ?? [];

  const build = (
    from: LibraryQueueTrack,
    to: LibraryQueueTrack,
    avoid: number[] = [],
  ) => {
    setStart(from);
    setEnd(to);
    setEditing(null);
    mix.mutate(
      { from: from.libraryTrackId, to: to.libraryTrackId, avoid },
      {
        onSuccess: (found) => {
          const same =
            avoid.length > 0 &&
            found.length > 0 &&
            avoid.every((id, i) => found[i + 1]?.libraryTrackId === id);
          if (same) {
            Burnt.toast({
              title: "Couldn’t find a different mix for these songs",
              preset: "none",
            });
          }
        },
      },
    );
  };

  const choose = (song: LibraryQueueTrack) => {
    const from = editing === "start" ? song : start;
    const to = editing === "end" ? song : end;
    if (from && to) build(from, to);
    else {
      setStart(from);
      setEnd(to);
      setEditing(null);
    }
  };

  const playMix = async () => {
    if (!start || !end) return;
    const started = await startQueue(queueTracksToPlayerTracks(tracks), {
      albumTitle: `${start.title} to ${end.title}`,
      artistName: "",
      coverPath: null,
      artworkUrl: null,
      albumMbid: null,
      artistMbid: null,
    });
    if (started) sheet.close();
  };

  const change = (which: End) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Change ${which === "start" ? start?.title : end?.title}`}
      hitSlop={8}
      onPress={() => setEditing(which)}
    >
      <Text style={[styles.change, { color: colors.brand }]}>Change</Text>
    </Pressable>
  );

  if (editing) {
    return (
      <AppSheet sheet={sheet} background="card">
        <SongSearch
          end={editing}
          other={editing === "start" ? end : start}
          onChoose={choose}
          onCancel={() => setEditing(null)}
        />
      </AppSheet>
    );
  }

  let middle = null;
  if (start && end) {
    const between = tracks.slice(1, -1);
    const length = tracks.reduce((total, t) => total + (t.durationMs ?? 0), 0);
    if (mix.isPending) {
      middle = (
        <ActivityIndicator style={styles.status} color={colors.subtle} />
      );
    } else if (mix.isError) {
      middle = (
        <View style={styles.status}>
          <Text variant="caption">Couldn’t build this mix</Text>
          <Button
            variant="inline"
            title="Try Again"
            onPress={() => build(start, end)}
          />
        </View>
      );
    } else if (tracks.length === 0) {
      middle = (
        <Text variant="caption" style={styles.status}>
          Not enough matching songs
        </Text>
      );
    } else {
      middle = (
        <>
          <Text
            variant="caption"
            style={[styles.label, { color: colors.subtle }]}
          >
            In Between
          </Text>
          {between.map((song) => (
            <SongRow key={song.id} song={song} />
          ))}
          <Text variant="caption" style={[styles.inset, styles.total]}>
            {[trackTotal(tracks.length), formatListLength(length)]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <View style={[styles.inset, styles.actions]}>
            <Button title="Play Mix" onPress={() => void playMix()} />
            <View style={styles.secondary}>
              {canSave ? (
                <Button
                  variant="inline"
                  title="Save as Playlist"
                  onPress={() => setNaming(true)}
                />
              ) : (
                <View />
              )}
              <Button
                variant="inline"
                title="Try Again"
                onPress={() =>
                  build(
                    start,
                    end,
                    between.map((song) => song.libraryTrackId),
                  )
                }
              />
            </View>
          </View>
        </>
      );
    }
  }

  return (
    <AppSheet sheet={sheet} background="card">
      <SheetHeader title="Bridge Two Songs" />
      <AppSheetScrollView>
        <Text
          variant="caption"
          style={[styles.label, { color: colors.subtle }]}
        >
          {END_LABEL.start}
        </Text>
        {start ? (
          <SongRow song={start} trailing={change("start")} />
        ) : (
          <ChooseRow end="start" onPress={() => setEditing("start")} />
        )}
        {start && end ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Swap songs"
            onPress={() => build(end, start)}
            style={styles.swap}
          >
            <AppIcon name="swapSongs" size={20} color={colors.brand} />
          </Pressable>
        ) : null}
        <Text
          variant="caption"
          style={[styles.label, { color: colors.subtle }]}
        >
          {END_LABEL.end}
        </Text>
        {end ? (
          <SongRow song={end} trailing={change("end")} />
        ) : (
          <ChooseRow end="end" onPress={() => setEditing("end")} />
        )}
        {middle}
      </AppSheetScrollView>
      {naming ? (
        <NewPlaylistSheet
          tracks={tracks.map(sharedTrack)}
          subtitle={trackTotal(tracks.length)}
          onCreated={(name) =>
            sheet.close(() => notifyDone(`Created “${name}”`))
          }
          onFailed={(err) => notifyError("Couldn't create playlist", err)}
          onDismiss={() => setNaming(false)}
        />
      ) : null}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
    minHeight: 40,
  },
  title: {
    flexShrink: 1,
    fontSize: 20,
    ...Fonts.semiBold,
  },
  label: {
    paddingHorizontal: 16,
    paddingTop: 12,
    ...Fonts.semiBold,
  },
  inset: {
    paddingHorizontal: 16,
  },
  chooseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: MEDIA_ROW_PADDING,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chooseArt: {
    width: 56,
    height: 56,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  chooseText: {
    ...Fonts.medium,
  },
  change: {
    fontSize: 15,
    ...Fonts.medium,
  },
  swap: {
    alignSelf: "center",
    padding: 6,
  },
  status: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
    textAlign: "center",
  },
  total: {
    paddingTop: 8,
  },
  actions: {
    paddingTop: 12,
    paddingBottom: 16,
    gap: 8,
  },
  secondary: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
});
