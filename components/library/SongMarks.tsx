import { StyleSheet, View, type ColorValue } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import {
  useIsFavoriteSong,
  type FavoriteSongRef,
} from "@/hooks/library/use-library-favorites";
import { useColors } from "@/hooks/use-colors";
import { useIsTrackSaved } from "@/lib/offline/saved-library";
import { libraryIdsOf, type PlayerTrack } from "@/lib/player/track-item";

const MARK_SIZE = 13;
const FAVORITE_LABEL = "Favorite";
const SAVED_LABEL = "Saved offline";

export type SongMarkState = { favorite: boolean; saved: boolean };

/**
 * A null `song` leaves the heart off, and a null `savedId` leaves ↓ off, for a
 * list where every row would carry it.
 */
export function useSongMarks(
  song: FavoriteSongRef | null,
  savedId: string | null,
): SongMarkState {
  const favorite = useIsFavoriteSong(song) === true;
  const saved = useIsTrackSaved(savedId ?? "");
  return { favorite, saved: !!savedId && saved };
}

/**
 * A queued song as a row looks it up. Radio and search queue Library songs
 * without a favorite key, so the stream path's track id finds those.
 */
export function playerTrackSong(track: PlayerTrack): FavoriteSongRef {
  return {
    favorite: track.favorite,
    libraryTrackId: libraryIdsOf(track.streamPath)?.libraryTrackId ?? null,
    trackMbid: track.trackMbid,
  };
}

/**
 * For a row with a label of its own, which screen readers read instead of
 * the marks inside it.
 */
export function songMarksLabel({ favorite, saved }: SongMarkState): string {
  return [favorite ? FAVORITE_LABEL : null, saved ? SAVED_LABEL : null]
    .flatMap((label) => (label ? [`, ${label}`] : []))
    .join("");
}

/** The ♥ and ↓ before a song row's artist. Nothing when neither holds. */
export function SongMarks({
  favorite,
  saved,
  heartColor,
  savedColor,
  decorative = false,
}: SongMarkState & {
  /** For a row on the player's tint, whose colors differ. */
  heartColor?: ColorValue;
  savedColor?: ColorValue;
  /**
   * For a line whose own label says them, as a queue row's does through
   * songMarksLabel. TalkBack would otherwise stop on each mark as well.
   */
  decorative?: boolean;
}) {
  const colors = useColors();
  if (!favorite && !saved) return null;
  return (
    <View style={styles.marks}>
      {favorite ? (
        <AppIcon
          name="favorited"
          size={MARK_SIZE}
          color={heartColor ?? colors.brand}
          accessibilityLabel={decorative ? undefined : FAVORITE_LABEL}
        />
      ) : null}
      {saved ? (
        <AppIcon
          name="savedOffline"
          size={MARK_SIZE}
          color={savedColor ?? colors.subtle}
          accessibilityLabel={decorative ? undefined : SAVED_LABEL}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  marks: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});
