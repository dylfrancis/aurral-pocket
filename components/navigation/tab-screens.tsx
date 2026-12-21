import { Stack } from "expo-router";
import {
  DETAIL_SCREEN_OPTIONS,
  FULL_BLEED_SCREEN_OPTIONS,
  SEARCH_PLACEHOLDERS,
  SAVED_ARTIST_SONGS_SCREEN_OPTIONS,
  TOP_TRACKS_SCREEN_OPTIONS,
  artistFavoritesScreenOptions,
  artistListScreenOptions,
  artistSongsScreenOptions,
  layoutSearchBar,
  opaqueHeaderOptions,
} from "@/constants/navigation";

// Bare paths resolve inside the current tab, so every tab that can reach a
// page declares it. The page's route file sits once in a folder named for all
// of those tabs, like `(library,search)`, which Expo Router gives each of them.

type ScreenColors = { background: string; text: string; subtle: string };

/** Library › Albums, which Discover's Recently Added row also opens. */
export function albumsScreen(colors: ScreenColors) {
  return (
    <Stack.Screen
      key="albums"
      name="albums"
      options={{
        title: "Albums",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
      }}
    />
  );
}

/** An album, an artist and every page the two open. */
export function artistScreens(colors: ScreenColors) {
  return [
    <Stack.Screen
      key="artist/[mbid]"
      name="artist/[mbid]"
      options={FULL_BLEED_SCREEN_OPTIONS}
    />,
    <Stack.Screen
      key="album/[ref]"
      name="album/[ref]"
      options={FULL_BLEED_SCREEN_OPTIONS}
    />,
    <Stack.Screen
      key="release/[mbid]"
      name="release/[mbid]"
      options={DETAIL_SCREEN_OPTIONS}
    />,
    <Stack.Screen
      key="artist/albums"
      name="artist/albums"
      options={artistListScreenOptions("albums", colors)}
    />,
    <Stack.Screen
      key="artist/releases"
      name="artist/releases"
      options={artistListScreenOptions("releases", colors)}
    />,
    <Stack.Screen
      key="artist/top-tracks"
      name="artist/top-tracks"
      options={TOP_TRACKS_SCREEN_OPTIONS}
    />,
    <Stack.Screen
      key="artist/songs"
      name="artist/songs"
      options={artistSongsScreenOptions(colors)}
    />,
    <Stack.Screen
      key="artist/saved-songs"
      name="artist/saved-songs"
      options={SAVED_ARTIST_SONGS_SCREEN_OPTIONS}
    />,
    <Stack.Screen
      key="artist/favorites"
      name="artist/favorites"
      options={artistFavoritesScreenOptions(colors)}
    />,
    <Stack.Screen
      key="activity"
      name="activity"
      options={{
        title: "Activity",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
      }}
    />,
  ];
}

/** The full lists a Favorites row's heading opens. */
export function favoritesScreens(colors: ScreenColors) {
  return [
    <Stack.Screen
      key="favorite-artists"
      name="favorite-artists"
      options={{
        title: "Favorite Artists",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.artists, colors),
      }}
    />,
    <Stack.Screen
      key="favorite-albums"
      name="favorite-albums"
      options={{
        title: "Favorite Albums",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
      }}
    />,
  ];
}

/** A playlist's page and its editor, which opens in the same tab. */
export function playlistScreens(colors: ScreenColors) {
  return [
    <Stack.Screen
      key="playlist/[id]"
      name="playlist/[id]"
      options={{
        ...DETAIL_SCREEN_OPTIONS,
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.playlist, colors),
      }}
    />,
    <Stack.Screen
      key="playlist-edit"
      name="playlist-edit"
      options={{
        title: "Edit Playlist",
        headerBackButtonDisplayMode: "minimal",
        // The screen draws Cancel there.
        headerBackVisible: false,
        presentation: "card",
        ...opaqueHeaderOptions(colors),
      }}
    />,
  ];
}

/** A flow's page and its editor, which opens in the same tab. */
export function flowScreens(colors: ScreenColors) {
  return [
    <Stack.Screen
      key="flow/[id]"
      name="flow/[id]"
      options={{
        ...DETAIL_SCREEN_OPTIONS,
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.flow, colors),
      }}
    />,
    <Stack.Screen
      key="flow-edit"
      name="flow-edit"
      options={{
        title: "Edit Flow",
        headerBackButtonDisplayMode: "minimal",
        // The screen draws Cancel there.
        headerBackVisible: false,
        presentation: "card",
        ...opaqueHeaderOptions(colors),
      }}
    />,
  ];
}

/** A Made for You or Deezer playlist's page. */
export function editorialPlaylistScreen() {
  return (
    <Stack.Screen
      key="editorial/[provider]/[id]"
      name="editorial/[provider]/[id]"
      options={DETAIL_SCREEN_OPTIONS}
    />
  );
}

/** The songs Shazam identified, opened from the Shazam sheet. */
export function shazamHistoryScreen() {
  return (
    <Stack.Screen
      key="shazam-history"
      name="shazam-history"
      options={{
        title: "Shazam History",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
      }}
    />
  );
}

/** The pages Discover's first screen opens, in its tab or under Library. */
export function discoverScreens(colors: ScreenColors) {
  return [
    shazamHistoryScreen(),
    <Stack.Screen
      key="list/[kind]"
      name="list/[kind]"
      options={{
        headerLargeTitleEnabled: false,
        headerBackButtonDisplayMode: "minimal",
      }}
    />,
    editorialPlaylistScreen(),
    <Stack.Screen
      key="explore/[category]"
      name="explore/[category]"
      options={({ route }) => ({
        title: (route.params as { name?: string })?.name ?? "Explore",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
      })}
    />,
    <Stack.Screen
      key="explore/genres"
      name="explore/genres"
      options={{
        title: "Genres",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.exploreGenres, colors),
      }}
    />,
    <Stack.Screen
      key="keep-exploring"
      name="keep-exploring"
      options={{
        title: "Keep Exploring",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
      }}
    />,
    <Stack.Screen
      key="explore-playlists"
      name="explore-playlists"
      options={({ route }) => ({
        title: (route.params as { name?: string })?.name ?? "Playlists",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.explorePlaylists, colors),
      })}
    />,
    <Stack.Screen
      key="trending/[chart]"
      name="trending/[chart]"
      options={({ route }) => {
        const { chart, name } = (route.params ?? {}) as {
          chart?: string;
          name?: string;
        };
        return {
          title: chart === "songs" ? "Top Songs" : name ? `Top ${name}` : "",
          headerLargeTitleEnabled: true,
          headerBackButtonDisplayMode: "minimal",
        };
      }}
    />,
    <Stack.Screen
      key="tag-results"
      name="tag-results"
      options={({ route }) => ({
        title: (route.params as { q?: string })?.q ?? "Results",
        headerBackButtonDisplayMode: "minimal",
      })}
    />,
    <Stack.Screen
      key="nearby-shows"
      name="nearby-shows"
      options={{
        title: "Shows Near You",
        headerLargeTitleEnabled: true,
        headerBackButtonDisplayMode: "minimal",
        ...layoutSearchBar(SEARCH_PLACEHOLDERS.nearbyShows, colors),
      }}
    />,
  ];
}
