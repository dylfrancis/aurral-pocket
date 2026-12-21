import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useItemActions } from "@/components/actions/item-actions-context";
import { savedAlbumTarget } from "@/components/actions/targets";
import { AlbumCategoryList } from "@/components/artist/AlbumCategoryList";
import { ArtistPageScroll } from "@/components/artist/ArtistPageScroll";
import { ArtistSongsSection } from "@/components/artist/ArtistSongsSection";
import { AlbumCard } from "@/components/library/AlbumCard";
import { ArtistHero } from "@/components/library/ArtistHero";
import { EmptyState } from "@/components/library/EmptyState";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import {
  useArtistPageLayout,
  type ArtistPageSectionId,
} from "@/hooks/library/use-artist-page-layout";
import { savedAlbumCard } from "@/hooks/offline/use-saved-albums";
import { useSavedArtist } from "@/hooks/offline/use-saved-artist";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useColors } from "@/hooks/use-colors";
import { isValidMbid } from "@/lib/blocklist";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import type { SongArtistLink } from "@/lib/song-links";

/**
 * The artist page with no connection: the artist's albums and songs saved on
 * the phone, read only from the phone's own record.
 */
export function SavedArtistPage({
  artist,
  coverUrl,
}: {
  artist: SongArtistLink;
  coverUrl?: string;
}) {
  const colors = useColors();
  const router = useRouter();
  const itemActions = useItemActions();
  const saved = useSavedArtist(artist);
  const { name, albums } = saved;
  const { sections } = useArtistPageLayout();
  useBackSwipeStrip();

  if (albums.length === 0 && saved.songs.length === 0) {
    return (
      <ScreenCenter>
        <EmptyState
          icon="offline"
          message={`Nothing by ${name || "this artist"} is saved on this phone`}
        />
      </ScreenCenter>
    );
  }

  // Both show even when Settings › Artist Page hides one, since they're all
  // the page has. Its order holds.
  const savedSections: Partial<Record<ArtistPageSectionId, ReactNode>> = {
    songs: (
      <ArtistSongsSection
        key="songs"
        title="Songs"
        pills={[]}
        selected={null}
        onSelect={() => {}}
        songs={saved.songs}
        itemIds={saved.itemIds}
        onPlayFrom={saved.playFrom}
        onOpenActions={saved.openActions}
        onQueue={saved.queueAt}
        onShowAll={() =>
          router.push({ pathname: "/artist/saved-songs", params: artist })
        }
      />
    ),
    discography: (
      <View key="discography" style={styles.albums}>
        <AlbumCategoryList
          section="albums"
          label="Albums"
          items={albums}
          keyExtractor={(album) => album.id}
          renderItem={(album) => (
            <AlbumCard
              album={savedAlbumCard(album)}
              savedId={album.id}
              onPress={() => router.push(savedAlbumRoute(album))}
              onLongPress={() =>
                itemActions.openAlbum({
                  ...savedAlbumTarget(album),
                  showArtist: false,
                })
              }
            />
          )}
        />
      </View>
    ),
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ArtistPageScroll
        artistName={name}
        hero={(scrollY) => (
          <ArtistHero
            artist={{
              mbid: isValidMbid(artist.mbid) ? artist.mbid : "",
              artistName: name,
              coverUrl,
            }}
            note="Saved Offline"
            scrollY={scrollY}
            inLibrary
            play={{
              disabled: false,
              onPlay: () => saved.playAll(false),
              onShuffle: () => saved.playAll(true),
            }}
          />
        )}
      >
        {sections.map(({ id }) => savedSections[id])}
      </ArtistPageScroll>
      <TrackActionsSheet
        target={saved.actions.target}
        onClose={saved.actions.close}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  albums: {
    paddingTop: 8,
  },
});
