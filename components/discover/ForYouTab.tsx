import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { LibraryAlbumRail } from "@/components/library/LibraryAlbumRail";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import { useMadeForYouResponse } from "@/hooks/discover/use-editorial-playlists";
import { usePlaylistsForYou } from "@/hooks/discover/use-explore";
import { useExploreArtists } from "@/hooks/discover/use-explore-artists";
import { useOpenExplore } from "@/hooks/discover/use-open-explore";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import { useColors } from "@/hooks/use-colors";
import { useOpenArtist } from "@/hooks/use-open-artist";
import {
  ARTIST_ROW_SIZE,
  artistRow,
  libraryMixes,
} from "@/lib/discover/explore";
import { getEventUrl } from "@/lib/discover/nearby-shows";
import { recentReleaseRouteParams } from "@/lib/discover/releases";
import type {
  ConcertEvent,
  DiscoveryArtist,
  RecentReleaseAlbum,
} from "@/lib/types/search";
import { ArtistRail } from "./ArtistRail";
import { BridgeSongsSheet } from "./BridgeSongsSheet";
import { EditorialPlaylistRail } from "./EditorialPlaylistRail";
import { mixCardCaption, useSourceCaption } from "./playlist-caption";
import { RecentReleasesSection } from "./RecentReleasesSection";
import { ShowsNearYouSection } from "./ShowsNearYouSection";
import { StartWithASongSection } from "./StartWithASongSection";

const ARTIST_ROWS_TOTAL = ARTIST_ROW_SIZE * 3;

const genreOf = (artist: DiscoveryArtist) =>
  artist.matchedTags[0] || artist.tags?.[0];

function FindArtistsCard({ onRetry }: { onRetry?: () => void }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Card bordered style={styles.emptyCard}>
      <AppIcon
        name={onRetry ? "warning" : "recommended"}
        size={32}
        color={colors.subtle}
      />
      <Text variant="body" style={[styles.emptyTitle, { color: colors.text }]}>
        {onRetry ? "Couldn’t Load Recommendations" : "Find Artists You Love"}
      </Text>
      {onRetry ? (
        <Button title="Try Again" onPress={onRetry} />
      ) : (
        <>
          <Text variant="caption" style={{ color: colors.subtle }}>
            Play or favorite music to shape your recommendations.
          </Text>
          <Button
            title="Search Artists"
            onPress={() => router.navigate("/(app)/(tabs)/(search)")}
          />
        </>
      )}
    </Card>
  );
}

function BridgeButton({ onPress }: { onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.bridge,
        { backgroundColor: colors.card, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <AppIcon name="bridge" size={14} color={colors.text} />
      <Text style={[styles.bridgeText, { color: colors.text }]}>
        Bridge Two Songs
      </Text>
    </Pressable>
  );
}

function LibraryMixesSection() {
  const open = useOpenExplore();
  const { data, isError, refetch } = useMadeForYouResponse();
  const [bridging, setBridging] = useState(false);
  const mixes = libraryMixes(data);
  const canBridge = data?.canBridge ?? false;

  const bridge = canBridge ? (
    <BridgeButton onPress={() => setBridging(true)} />
  ) : undefined;
  let row = null;
  if (mixes.length > 0) {
    row = (
      <EditorialPlaylistRail
        title="From Your Library"
        playlists={mixes}
        caption={mixCardCaption}
        trailing={bridge}
        onViewAll={() =>
          open.playlists({
            collection: "made-for-you",
            name: "From Your Library",
          })
        }
      />
    );
  } else if (canBridge) {
    row = (
      <View style={styles.rail}>
        <SectionHeader title="From Your Library" trailing={bridge} />
      </View>
    );
  } else if (isError) {
    row = (
      <View style={styles.rail}>
        <SectionHeader
          title="From Your Library"
          trailing={
            <Button
              variant="inline"
              title="Try Again"
              onPress={() => void refetch()}
            />
          }
        />
      </View>
    );
  }

  return (
    <>
      {row}
      {bridging ? (
        <BridgeSongsSheet onDismiss={() => setBridging(false)} />
      ) : null}
    </>
  );
}

function PlaylistsYouMightLike() {
  const open = useOpenExplore();
  const caption = useSourceCaption();
  const { playlists } = usePlaylistsForYou();
  if (playlists.length === 0) return null;
  return (
    <EditorialPlaylistRail
      title="Playlists You Might Like"
      playlists={playlists}
      caption={caption}
      onViewAll={() =>
        open.playlists({
          collection: "for-you",
          name: "Playlists You Might Like",
        })
      }
    />
  );
}

type Props = {
  onShowNewReleases: () => void;
};

/** The web's For You rows, in its order. */
export function ForYouTab({ onShowNewReleases }: Props) {
  const router = useRouter();
  const openArtist = useOpenArtist();
  const open = useOpenExplore();
  const {
    artists,
    isLoading,
    isFetchingMore,
    canLoadMore,
    stalled,
    loadMore,
    isError,
    retry,
  } = useExploreArtists();
  const { isInLibrary } = useLibraryLookup(
    artists.slice(0, ARTIST_ROWS_TOTAL).map((artist) => artist.id),
  );

  // Fills the three rows when the recommendations alone fall short.
  const short = artists.length < ARTIST_ROWS_TOTAL;
  useEffect(() => {
    if (short && !isLoading && !isFetchingMore && !stalled && canLoadMore) {
      loadMore();
    }
  }, [short, isLoading, isFetchingMore, stalled, canLoadMore, loadMore]);

  const openDiscoveryArtist = useCallback(
    (artist: DiscoveryArtist) =>
      openArtist({ mbid: artist.id, name: artist.name }),
    [openArtist],
  );
  const openRelease = useCallback(
    (album: RecentReleaseAlbum) =>
      router.push({
        pathname: "/release/[mbid]",
        params: recentReleaseRouteParams(album),
      }),
    [router],
  );
  const openShow = useCallback((show: ConcertEvent) => {
    const url = getEventUrl(show.url);
    if (url) Linking.openURL(url).catch(() => {});
  }, []);

  const noArtists = !isLoading && !isFetchingMore && artists.length === 0;
  const keepExploring = artistRow(artists, 2);

  return (
    <>
      {noArtists ? (
        <FindArtistsCard onRetry={isError ? () => void retry() : undefined} />
      ) : (
        <ArtistRail
          title="Recommended Artists"
          artists={artistRow(artists, 0)}
          subtitle={genreOf}
          isInLibrary={isInLibrary}
          onArtistPress={openDiscoveryArtist}
          onViewAll={() =>
            router.push({
              pathname: "/list/[kind]",
              params: { kind: "recommended" },
            })
          }
          viewAllCard
          isLoading={isLoading}
          style={styles.rail}
        />
      )}
      <StartWithASongSection />
      <View style={styles.rail}>
        <LibraryAlbumRail title="Recently Added" sort="newest" />
      </View>
      <RecentReleasesSection
        onAlbumPress={openRelease}
        onViewAll={onShowNewReleases}
      />
      <LibraryMixesSection />
      <PlaylistsYouMightLike />
      <ArtistRail
        title="More Artists for You"
        artists={artistRow(artists, 1)}
        subtitle={genreOf}
        isInLibrary={isInLibrary}
        onArtistPress={openDiscoveryArtist}
        style={styles.rail}
      />
      <ShowsNearYouSection
        onShowPress={openShow}
        onViewAll={() => router.push("/nearby-shows")}
      />
      {keepExploring.length === 0 && stalled && canLoadMore ? (
        <View style={styles.rail}>
          <SectionHeader title="Keep Exploring" />
          <View style={styles.retry}>
            <Text variant="caption">Couldn’t load more artists</Text>
            <Button variant="inline" title="Try Again" onPress={loadMore} />
          </View>
        </View>
      ) : (
        <ArtistRail
          title="Keep Exploring"
          artists={keepExploring}
          subtitle={genreOf}
          isInLibrary={isInLibrary}
          onArtistPress={openDiscoveryArtist}
          onViewAll={open.keepExploring}
          viewAllCard
          isLoading={keepExploring.length === 0 && isFetchingMore}
          style={styles.rail}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  rail: {
    paddingTop: 12,
  },
  retry: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  emptyCard: {
    margin: 16,
    padding: 20,
    gap: 10,
    alignItems: "flex-start",
  },
  emptyTitle: {
    fontSize: 16,
    ...Fonts.semiBold,
  },
  bridge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.round,
  },
  bridgeText: {
    fontSize: 13,
    ...Fonts.semiBold,
  },
});
