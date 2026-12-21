import { useMemo } from "react";
import { StyleSheet } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ArtistSongList } from "@/components/artist/ArtistSongList";
import { topTrackSong } from "@/components/artist/ArtistSongRow";
import { TopTracksSkeleton } from "@/components/artist/TopTracksSkeleton";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { Text } from "@/components/ui/Text";
import { ARTIST_SONGS_SHOW_OPTIONS } from "@/components/artist/artist-songs-filter-types";
import { useArtistTopTracks } from "@/hooks/library/use-artist-top-tracks";
import { useShownTopTracks } from "@/hooks/library/use-artist-song-views";
import { useTopTracksPlayback } from "@/hooks/library/use-top-tracks-playback";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";

type RouteParams = {
  mbid: string;
  artistName?: string;
  /** The artist page's filter, when it narrows the list. */
  show?: string;
};

/** Every top track of an artist, opened from the artist page's Show All. */
export function TopTracksScreen() {
  const { mbid, artistName = "", show } = useLocalSearchParams<RouteParams>();
  const { isInLibrary } = useLibraryLookup([mbid]);
  const { topTracks: allTopTracks, isLoading } = useArtistTopTracks(
    mbid,
    artistName,
    isInLibrary(mbid),
  );
  const topTracks = useShownTopTracks(
    allTopTracks,
    ARTIST_SONGS_SHOW_OPTIONS.find((option) => option.value === show)?.value ??
      "everything",
  );
  const { itemIds, playFrom, openActions, queueAt, actions } =
    useTopTracksPlayback(topTracks, artistName, mbid);
  useBackSwipeStrip();

  const songs = useMemo(
    () =>
      topTracks.map((topTrack) =>
        topTrackSong(topTrack, { name: artistName, mbid }),
      ),
    [topTracks, artistName, mbid],
  );

  return (
    <>
      <ArtistSongList
        songs={songs}
        itemIds={itemIds}
        onPlayFrom={playFrom}
        onOpenActions={openActions}
        onQueue={queueAt}
        empty={
          isLoading ? (
            <TopTracksSkeleton count={10} />
          ) : (
            <Text variant="caption" style={styles.empty}>
              No top tracks to show
            </Text>
          )
        }
      />
      <TrackActionsSheet target={actions.target} onClose={actions.close} />
    </>
  );
}

const styles = StyleSheet.create({
  empty: {
    textAlign: "center",
    paddingVertical: 48,
  },
});
