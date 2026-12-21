import { StyleSheet } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ArtistSongList } from "@/components/artist/ArtistSongList";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { Text } from "@/components/ui/Text";
import { useSavedArtist } from "@/hooks/offline/use-saved-artist";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";

/**
 * Every song by an artist saved on the phone, opened from the offline artist
 * page's Show All. It stays on the phone's songs if the connection returns.
 */
export function SavedArtistSongsScreen() {
  const { mbid, name = "" } = useLocalSearchParams<{
    /** The artist's MBID or Library id. */
    mbid: string;
    name?: string;
  }>();
  const saved = useSavedArtist({ mbid, name });
  useBackSwipeStrip();

  return (
    <>
      <ArtistSongList
        songs={saved.songs}
        itemIds={saved.itemIds}
        onPlayFrom={saved.playFrom}
        onOpenActions={saved.openActions}
        onQueue={saved.queueAt}
        empty={
          <Text variant="caption" style={styles.empty}>
            No songs saved offline
          </Text>
        }
      />
      <TrackActionsSheet
        target={saved.actions.target}
        onClose={saved.actions.close}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: {
    textAlign: "center",
    paddingVertical: 48,
  },
});
