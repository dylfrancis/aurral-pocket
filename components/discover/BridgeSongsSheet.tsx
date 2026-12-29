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
import { IconButton } from "@/components/ui/IconButton";
import { MEDIA_ROW_PADDING, MediaRow } from "@/components/ui/MediaRow";
import { NativeSlider } from "@/components/ui/NativeSlider";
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

/** Songs in a mix, counting the two picked. */
const MIN_LENGTH = 5;
const MAX_LENGTH = 20;
const DEFAULT_LENGTH = 8;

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

function LengthSlider({
  length,
  onChange,
  onCommit,
}: {
  length: number;
  onChange: (length: number) => void;
  onCommit: (length: number) => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.lengthRow}>
      <Text variant="caption">{MIN_LENGTH}</Text>
      <View style={styles.slider}>
        <NativeSlider
          value={length}
          min={MIN_LENGTH}
          max={MAX_LENGTH}
          step={1}
          filledTrackColor={colors.brand}
          unfilledTrackColor={colors.separator}
          thumbColor={colors.brand}
          accessibilityLabel={`Mix length, ${trackTotal(length)}`}
          // The platforms step in floats, and Aurral takes whole numbers only.
          onValueChange={(value) => onChange(Math.round(value))}
          onSlidingComplete={(value) => onCommit(Math.round(value))}
        />
      </View>
      <Text variant="caption">{MAX_LENGTH}</Text>
    </View>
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
 * Pick a song to start with and one to end with; Aurral fills in songs that
 * lead from one to the other. Mounts only while open.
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
  const [length, setLength] = useState(DEFAULT_LENGTH);
  // Stays up while the same two songs rebuild: the sheet fits its content, so
  // an empty list would shrink it and pull the slider out from under a finger.
  const [tracks, setTracks] = useState<LibraryQueueTrack[]>([]);
  const mix = useMutation({ mutationFn: bridgeSongs, retry: false });

  const build = (
    from: LibraryQueueTrack,
    to: LibraryQueueTrack,
    { size = length, avoid = [] }: { size?: number; avoid?: number[] } = {},
  ) => {
    if (from.id !== start?.id || to.id !== end?.id) setTracks([]);
    setStart(from);
    setEnd(to);
    setEditing(null);
    mix.mutate(
      { from: from.libraryTrackId, to: to.libraryTrackId, length: size, avoid },
      {
        onSuccess: (found) => {
          setTracks(found);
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

  const commitLength = (size: number) => {
    setLength(size);
    if (start && end && size !== mix.variables?.length) {
      build(start, end, { size });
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

  let result = null;
  if (start && end) {
    if (mix.isError) {
      result = (
        <View style={styles.status}>
          <Text variant="caption">Couldn’t build this mix</Text>
          <Button
            variant="inline"
            title="Try Again"
            onPress={() => build(start, end)}
          />
        </View>
      );
    } else if (tracks.length > 0) {
      const between = tracks.slice(1, -1);
      const rebuilding = mix.isPending && styles.rebuilding;
      result = (
        <>
          <View style={[styles.inset, styles.actions]}>
            <Button
              title="Play Mix"
              loading={mix.isPending}
              onPress={() => void playMix()}
            />
            <View style={[styles.secondary, rebuilding]}>
              {canSave ? (
                <Button
                  variant="inline"
                  title="Save as Playlist"
                  disabled={mix.isPending}
                  onPress={() => setNaming(true)}
                />
              ) : (
                <View />
              )}
              <Button
                variant="inline"
                title="Try Again"
                disabled={mix.isPending}
                onPress={() =>
                  build(start, end, {
                    avoid: between.map((song) => song.libraryTrackId),
                  })
                }
              />
            </View>
          </View>
          <View style={[styles.between, rebuilding]}>
            <Text
              variant="caption"
              style={[styles.label, { color: colors.subtle }]}
            >
              In Between
            </Text>
            {between.map((song) => (
              <SongRow key={song.id} song={song} />
            ))}
          </View>
        </>
      );
    } else if (mix.isPending) {
      result = (
        <ActivityIndicator style={styles.status} color={colors.subtle} />
      );
    } else {
      result = (
        <Text variant="caption" style={styles.status}>
          {length > MIN_LENGTH
            ? "Not enough matching songs. Try a shorter mix, or change either song."
            : "Not enough matching songs"}
        </Text>
      );
    }
  }

  // The time belongs to the mix shown, not to a length still being chosen.
  const mixTime =
    !mix.isPending && !mix.isError && tracks.length === length
      ? formatListLength(
          tracks.reduce((total, t) => total + (t.durationMs ?? 0), 0),
        )
      : "";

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
          <IconButton
            icon="swapSongs"
            size={32}
            iconSize={20}
            color={colors.brand}
            accessibilityLabel="Swap songs"
            onPress={() => build(end, start)}
            style={styles.swap}
          />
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
        {start && end ? (
          <View style={[styles.inset, styles.length]}>
            <Text variant="caption">
              {[trackTotal(length), mixTime].filter(Boolean).join(" · ")}
            </Text>
            <LengthSlider
              length={length}
              onChange={setLength}
              onCommit={commitLength}
            />
          </View>
        ) : null}
        {result}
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
  },
  status: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
    textAlign: "center",
  },
  length: {
    paddingTop: 16,
    gap: 4,
  },
  lengthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  slider: {
    flex: 1,
  },
  actions: {
    paddingTop: 12,
    gap: 8,
  },
  between: {
    paddingBottom: 16,
  },
  rebuilding: {
    opacity: 0.5,
  },
  secondary: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
});
