import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { EmptyState } from "@/components/library/EmptyState";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import {
  useCommunityPlaylists,
  useCatalogPlaylistSearch,
  useExplore,
  usePlaylistDirectory,
} from "@/hooks/discover/use-explore";
import { useExploreArtists } from "@/hooks/discover/use-explore-artists";
import { useOpenExplore } from "@/hooks/discover/use-open-explore";
import { useDebouncedValue } from "@/hooks/search/use-debounced-value";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import { useColors } from "@/hooks/use-colors";
import { SearchField } from "@/components/ui/SearchField";
import { useOpenArtist } from "@/hooks/use-open-artist";
import {
  artistsToExplore,
  matchingExploreTopics,
  PLAYLIST_RAIL_SIZE,
  sectionPlaylists,
} from "@/lib/discover/explore";
import type { ExplorePage, ExploreTopic } from "@/lib/types/explore";
import { ArtistRail } from "./ArtistRail";
import { EditorialPlaylistRail } from "./EditorialPlaylistRail";
import { ExploreShortcuts } from "./ExploreShortcuts";
import { ExploreTopicsSection } from "./ExploreTopicTiles";
import { useSourceCaption } from "./playlist-caption";
import { RailError } from "./RailError";

const TOPIC_RAIL_SIZE = 12;
const LEAD_ROWS = ["now-moment", "fresh"];

function ExploreRow({ page, id }: { page: ExplorePage; id: string }) {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const row = sectionPlaylists(page, id);
  if (!row || row.playlists.length === 0) return null;
  return (
    <EditorialPlaylistRail
      title={row.section.name}
      playlists={row.playlists}
      caption={caption}
      onViewAll={
        row.hasMore
          ? () => open.playlists({ section: id, name: row.section.name })
          : undefined
      }
    />
  );
}

function ArtistsToExplore() {
  const openArtist = useOpenArtist();
  const { recommendations, hidden } = useExploreArtists();
  const artists = useMemo(
    () => artistsToExplore(recommendations, hidden),
    [recommendations, hidden],
  );
  const { isInLibrary } = useLibraryLookup(artists.map((artist) => artist.id));
  return (
    <ArtistRail
      title="Artists to Explore"
      artists={artists}
      subtitle={(artist) => artist.tags?.[0] || artist.matchedTags[0]}
      isInLibrary={isInLibrary}
      onArtistPress={(artist) =>
        openArtist({ mbid: artist.id, name: artist.name })
      }
      style={styles.rail}
    />
  );
}

function ExploreRows({ page }: { page: ExplorePage }) {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const community = useCommunityPlaylists();
  const openTopic = (topic: ExploreTopic) =>
    open.category(topic.id, topic.name);
  const shared = (community.data?.playlists ?? []).slice(0, PLAYLIST_RAIL_SIZE);

  return (
    <>
      {LEAD_ROWS.map((id) => (
        <ExploreRow key={id} page={page} id={id} />
      ))}
      {page.hasEditorialCatalog ? (
        <ExploreTopicsSection
          title="Moods & Moments"
          topics={page.moods.slice(0, TOPIC_RAIL_SIZE)}
          onPress={openTopic}
          onViewAll={() => open.category("moods", "Moods & Moments")}
        />
      ) : null}
      <ExploreTopicsSection
        title="Browse Genres"
        topics={page.genres.slice(0, TOPIC_RAIL_SIZE)}
        onPress={openTopic}
        onViewAll={() => open.category("genres", "Genres")}
      />
      <ArtistsToExplore />
      <ExploreTopicsSection
        title="Browse Decades"
        decades
        topics={page.decades}
        onPress={openTopic}
        onViewAll={() => open.category("decades", "Decades")}
      />
      {shared.length > 0 ? (
        <EditorialPlaylistRail
          title="From the Community"
          playlists={shared}
          caption={caption}
          onViewAll={() =>
            open.playlists({
              collection: "community",
              name: "From the Community",
            })
          }
        />
      ) : null}
      {page.sections
        .filter((section) => !LEAD_ROWS.includes(section.id))
        .map((section) => (
          <ExploreRow key={section.id} page={page} id={section.id} />
        ))}
    </>
  );
}

function ExploreSearchResults({
  query,
  page,
}: {
  query: string;
  page: ExplorePage | null | undefined;
}) {
  const colors = useColors();
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const directory = usePlaylistDirectory();
  const term = useDebouncedValue(query);
  const playlists = useCatalogPlaylistSearch(term);
  const topics = matchingExploreTopics(query, page, directory.data);

  return (
    <>
      <ExploreTopicsSection
        title={
          page?.hasEditorialCatalog
            ? "Moods, Genres & Decades"
            : "Genres & Decades"
        }
        topics={topics}
        onPress={(topic) => open.category(topic.id, topic.name)}
      />
      {playlists.data && playlists.data.length > 0 ? (
        <EditorialPlaylistRail
          title="Playlists"
          playlists={playlists.data}
          caption={caption}
        />
      ) : playlists.isLoadingError ? (
        <RailError
          title="Playlists"
          message="Couldn’t search playlists"
          onRetry={() => void playlists.refetch()}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => open.searchAllMusic(query)}
        style={({ pressed }) => [
          styles.searchAll,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[styles.searchAllText, { color: colors.brand }]}>
          Search All Music for “{query}”
        </Text>
      </Pressable>
    </>
  );
}

/** Explore: shortcuts to moods, genres and decades, and Aurral's playlists. */
export function ExploreTab() {
  const open = useOpenExplore();
  const explore = useExplore();
  const [text, setText] = useState("");
  const query = text.trim();
  const page = explore.data;

  return (
    <View>
      <SearchField
        onChangeText={setText}
        placeholder={
          page?.hasEditorialCatalog
            ? "Moods, scenes, labels and genres"
            : "Playlists, genres and decades"
        }
        onSubmit={() => {
          if (query) open.searchAllMusic(query);
        }}
      />
      {query ? (
        <ExploreSearchResults query={query} page={page} />
      ) : (
        <>
          <View style={styles.shortcuts}>
            <ExploreShortcuts
              page={page}
              onOpen={(shortcut) =>
                open.category(shortcut.category, shortcut.name)
              }
            />
          </View>
          {explore.isPending ? (
            <View style={styles.loading}>
              <AlbumCategorySkeleton />
              <AlbumCategorySkeleton />
            </View>
          ) : explore.isLoadingError ? (
            <EmptyState
              icon="warning"
              message="Couldn’t load playlists"
              actionLabel="Try Again"
              onAction={() => void explore.refetch()}
            />
          ) : page ? (
            <ExploreRows page={page} />
          ) : (
            <EmptyState icon="playlist" message="No playlists on this server" />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shortcuts: {
    paddingTop: 8,
  },
  loading: {
    paddingTop: 12,
    gap: 16,
  },
  rail: {
    paddingTop: 12,
  },
  searchAll: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  searchAllText: {
    fontSize: 16,
    ...Fonts.medium,
  },
});
