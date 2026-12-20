import { useEffect, useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { EmptyState } from "@/components/library/EmptyState";
import { LazyCoversPage, useLazyCoversPage } from "@/components/ui/LazyCovers";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import {
  useCommunityPlaylists,
  useExplore,
} from "@/hooks/discover/use-explore";
import { useOpenExplore } from "@/hooks/discover/use-open-explore";
import { useColors } from "@/hooks/use-colors";
import { useOpenArtist } from "@/hooks/use-open-artist";
import {
  channelAlbums,
  channelArtists,
  channelPicks,
  isExploreChannel,
  isExploreHub,
  playlistHighlights,
  PLAYLIST_RAIL_SIZE,
  sectionPlaylists,
  withCommunityPicks,
} from "@/lib/discover/explore";
import { releaseRouteParams } from "@/lib/library-read";
import type { ExplorePage, ExploreTopic } from "@/lib/types/explore";
import type { EditorialPlaylistSummary } from "@/lib/types/search";
import { DiscoverRail } from "./DiscoverRail";
import { EditorialPlaylistRail } from "./EditorialPlaylistRail";
import { ExplorePlaylistGrid } from "./ExplorePlaylistGrid";
import { ExploreTopicsSection, ExploreTopicTiles } from "./ExploreTopicTiles";
import {
  ARTIST_CARD_WIDTH,
  HorizontalArtistCard,
} from "./HorizontalArtistCard";
import { useSourceCaption } from "./playlist-caption";

const ALBUM_CARD_SIZE = 140;

function ArtistsToKnow({ page }: { page: ExplorePage }) {
  const openArtist = useOpenArtist();
  return (
    <DiscoverRail
      title="Artists to Know"
      items={channelArtists(page)}
      keyOf={(entry) => entry.artistId}
      renderItem={(entry) => (
        <HorizontalArtistCard
          mbid={entry.artistId}
          name={entry.artistName}
          imageUrl={entry.image ?? entry.cover}
          onPress={() =>
            openArtist({ mbid: entry.artistId, name: entry.artistName })
          }
        />
      )}
      cardSize={ARTIST_CARD_WIDTH}
      cardShape="circle"
      style={styles.rail}
    />
  );
}

function AlbumsToExplore({ page }: { page: ExplorePage }) {
  const router = useRouter();
  return (
    <DiscoverRail
      title="Albums to Explore"
      items={channelAlbums(page)}
      keyOf={(entry) => entry.albumId}
      renderItem={(entry) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${entry.albumTitle} by ${entry.artistName}`}
          onPress={() =>
            router.push({
              pathname: "/release/[mbid]",
              params: releaseRouteParams({
                mbid: entry.albumId,
                title: entry.albumTitle,
                artistName: entry.artistName,
                artistMbid: entry.artistId,
              }),
            })
          }
          style={({ pressed }) => [
            styles.album,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <CoverArtImage
            type="album"
            mbid={entry.albumId}
            coverUrl={entry.cover ?? undefined}
            size={ALBUM_CARD_SIZE}
            borderRadius={10}
          />
          <Text variant="body" numberOfLines={1} style={styles.albumTitle}>
            {entry.albumTitle}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {entry.artistName}
          </Text>
        </Pressable>
      )}
      cardSize={ALBUM_CARD_SIZE}
      style={styles.rail}
    />
  );
}

/** One row of a category's page; its View All opens the whole row. */
const playlistKey = ({ provider, id }: EditorialPlaylistSummary) =>
  `${provider}:${id}`;

function CategoryRow({
  page,
  category,
  id,
  playlists,
  exclude,
}: {
  page: ExplorePage;
  category: string;
  id: string;
  /** In place of the row's own, such as picks with community playlists. */
  playlists?: EditorialPlaylistSummary[];
  /** Keys of playlists the page already shows above the row. */
  exclude?: ReadonlySet<string>;
}) {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const row = sectionPlaylists(page, id);
  if (!row) return null;
  const shown = (playlists ?? row.playlists).filter(
    (playlist) => !exclude?.has(playlistKey(playlist)),
  );
  if (shown.length === 0) return null;
  return (
    <EditorialPlaylistRail
      title={row.section.name}
      playlists={shown}
      caption={caption}
      onViewAll={
        row.section.total > shown.length || playlists
          ? () =>
              open.playlists({ category, section: id, name: row.section.name })
          : undefined
      }
    />
  );
}

function TopicRows({
  page,
  category,
}: {
  page: ExplorePage;
  category: string;
}) {
  const open = useOpenExplore();
  const openTopic = (topic: ExploreTopic) =>
    open.category(topic.id, topic.name);
  return (
    <>
      {category !== "moods" ? (
        <ExploreTopicsSection
          title="Keep Exploring"
          topics={page.genres}
          onPress={openTopic}
          onViewAll={() => open.category("genres", "Genres")}
        />
      ) : null}
      <ExploreTopicsSection
        title={page.decade ? "Other Decades" : "Browse Decades"}
        decades
        topics={page.decades.filter((d) => d.id !== category)}
        onPress={openTopic}
        onViewAll={() => open.category("decades", "Decades")}
      />
    </>
  );
}

function ChannelSections({
  page,
  category,
}: {
  page: ExplorePage;
  category: string;
}) {
  const open = useOpenExplore();
  const hub = isExploreHub(category);
  const community = useCommunityPlaylists({
    enabled: Boolean(page.genre || page.decade),
  });
  const picks = useMemo(
    () => channelPicks(page, community.data),
    [page, community.data],
  );
  const lead = page.sections.find((s) => s.id === "picks");
  const rest = page.sections.filter(
    (s) => s !== lead && !(page.decade && s.id === "years"),
  );

  return (
    <>
      {category === "moods" && page.moods.length > 0 ? (
        <View style={styles.tiles}>
          <ExploreTopicTiles
            topics={page.moods}
            onPress={(topic) => open.category(topic.id, topic.name)}
          />
        </View>
      ) : null}
      {lead && category === "labels" ? (
        <ExplorePlaylistGrid playlists={picks} />
      ) : lead ? (
        <CategoryRow
          page={page}
          category={category}
          id="picks"
          playlists={picks}
        />
      ) : null}
      {!hub ? <ArtistsToKnow page={page} /> : null}
      {page.decade ? (
        <CategoryRow page={page} category={category} id="years" />
      ) : null}
      {!hub ? <AlbumsToExplore page={page} /> : null}
      {rest.map((section) => (
        <CategoryRow
          key={section.id}
          page={page}
          category={category}
          id={section.id}
        />
      ))}
      <TopicRows page={page} category={category} />
    </>
  );
}

function DecadesSections({ page }: { page: ExplorePage }) {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  return (
    <>
      <View style={styles.tiles}>
        <ExploreTopicTiles
          decades
          topics={page.decades}
          onPress={(topic) => open.category(topic.id, topic.name)}
        />
      </View>
      {page.sections.map((section) => (
        <EditorialPlaylistRail
          key={section.id}
          title={section.name}
          playlists={section.playlists}
          caption={caption}
          onViewAll={() =>
            isExploreChannel(section.id)
              ? open.category(section.id, section.name)
              : open.playlists({
                  category: "decades",
                  section: section.id,
                  name: section.name,
                })
          }
        />
      ))}
    </>
  );
}

/**
 * Without Aurral's editorial catalog, the Playlists shortcut: its picks, the
 * community's playlists, then every row.
 */
function PlaylistsSections({ page }: { page: ExplorePage }) {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const community = useCommunityPlaylists();
  const shared = community.data?.playlists ?? [];
  const recommended = community.data?.recommended ?? [];
  const picks = withCommunityPicks(
    playlistHighlights(page.sections, page.forYou),
    shared,
    recommended.slice(0, Math.min(3, Math.floor(shared.length / 2))),
  );
  const others = shared.filter((playlist) => !picks.includes(playlist));
  const picked = new Set(picks.map(playlistKey));
  return (
    <>
      {picks.length > 0 ? (
        <EditorialPlaylistRail
          title="Playlist Picks"
          playlists={picks}
          caption={caption}
        />
      ) : null}
      {others.length > 0 ? (
        <EditorialPlaylistRail
          title="From the Community"
          playlists={others.slice(0, PLAYLIST_RAIL_SIZE)}
          caption={caption}
          onViewAll={() =>
            open.playlists({
              collection: "community",
              name: "From the Community",
            })
          }
        />
      ) : null}
      {page.sections.map((section) => (
        <CategoryRow
          key={section.id}
          page={page}
          category="home"
          id={section.id}
          exclude={picked}
        />
      ))}
    </>
  );
}

/** A mood, genre, decade, scene or label, or a hub that lists them. */
export function ExploreCategoryScreen() {
  const colors = useColors();
  const navigation = useNavigation();
  const { category = "" } = useLocalSearchParams<{
    category: string;
    name?: string;
  }>();
  // The Playlists shortcut reads Explore's home.
  const source = category === "playlists" ? undefined : category;
  const explore = useExplore(source);
  const page = explore.data;
  const { page: coversPage, check: checkCovers } = useLazyCoversPage();

  useEffect(() => {
    if (page?.name && category !== "playlists" && category !== "decades") {
      navigation.setOptions({ title: page.name });
    }
  }, [navigation, page?.name, category]);

  let content;
  if (explore.isPending) {
    content = (
      <View style={styles.loading}>
        <AlbumCategorySkeleton />
        <AlbumCategorySkeleton />
      </View>
    );
  } else if (explore.isLoadingError) {
    content = (
      <EmptyState
        icon="warning"
        message="Couldn’t load Explore"
        actionLabel="Try Again"
        onAction={() => void explore.refetch()}
      />
    );
  } else if (!page) {
    content = (
      <EmptyState icon="playlist" message="No playlists here right now" />
    );
  } else if (category === "playlists") {
    content = <PlaylistsSections page={page} />;
  } else if (category === "decades") {
    content = <DecadesSections page={page} />;
  } else {
    content = <ChannelSections page={page} category={category} />;
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      onScroll={checkCovers}
      onScrollEndDrag={checkCovers}
      onMomentumScrollEnd={checkCovers}
      onContentSizeChange={checkCovers}
      scrollEventThrottle={100}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <LazyCoversPage page={coversPage}>{content}</LazyCoversPage>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 32,
  },
  loading: {
    paddingTop: 12,
    gap: 16,
  },
  tiles: {
    paddingTop: 12,
  },
  rail: {
    paddingTop: 12,
  },
  album: {
    width: ALBUM_CARD_SIZE,
    gap: 2,
  },
  albumTitle: {
    marginTop: 6,
    ...Fonts.semiBold,
  },
});
