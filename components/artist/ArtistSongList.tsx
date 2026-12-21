import type { ReactElement } from "react";
import { FlatList, StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";
import {
  ArtistSongRow,
  type ArtistSong,
} from "@/components/artist/ArtistSongRow";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useColors } from "@/hooks/use-colors";

/** A whole numbered list of an artist's songs, opened from its Show All. */
export function ArtistSongList({
  songs,
  itemIds,
  onPlayFrom,
  onOpenActions,
  onQueue,
  empty,
}: {
  songs: ArtistSong[];
  /** The queue id of each row, in the same order. */
  itemIds: string[];
  onPlayFrom: (index: number) => void;
  onOpenActions: (index: number) => void;
  onQueue: (index: number, place: QueuePlace) => void;
  empty: ReactElement;
}) {
  const colors = useColors();
  return (
    <FlatList
      data={songs}
      renderItem={({ item, index }) => (
        <ArtistSongRow
          song={item}
          number={index + 1}
          highestNumber={songs.length}
          playerId={itemIds[index]}
          onPress={() => {
            void Haptics.selectionAsync();
            onPlayFrom(index);
          }}
          onOpenActions={() => onOpenActions(index)}
          onQueue={(place) => onQueue(index, place)}
        />
      )}
      keyExtractor={(song) => song.key}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      ListEmptyComponent={empty}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
});
