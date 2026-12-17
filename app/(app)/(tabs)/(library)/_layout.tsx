import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  discoverScreens,
  favoritesScreens,
  flowScreens,
  playlistScreens,
} from "@/components/navigation/tab-screens";
import { SEARCH_PLACEHOLDERS, layoutSearchBar } from "@/constants/navigation";
import { Stack } from "expo-router";
import { useHeaderColors } from "@/hooks/use-colors";

// A link that opens one of this tab's pages keeps the tab's home beneath it.
export const unstable_settings = {
  anchor: "index",
};

export default function LibraryLayout() {
  const colors = useHeaderColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Library",
            headerLargeTitleEnabled: true,
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.library, colors, {
              asButton: true,
            }),
          }}
        />
        <Stack.Screen
          name="artists"
          options={{
            title: "Artists",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.artists, colors),
          }}
        />
        <Stack.Screen
          name="albums"
          options={{
            title: "Albums",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
          }}
        />
        <Stack.Screen
          name="songs"
          options={{
            title: "Songs",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.songs, colors),
          }}
        />
        <Stack.Screen
          name="genres"
          options={{
            title: "Genres",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.genres, colors),
          }}
        />
        <Stack.Screen
          name="genre/[genre]"
          options={({ route }) => ({
            title: (route.params as { genre?: string })?.genre ?? "Genre",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
          })}
        />
        <Stack.Screen
          name="favorites"
          options={{
            title: "Favorites",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.favorites, colors),
          }}
        />
        {favoritesScreens(colors)}
        <Stack.Screen
          name="playlists"
          options={{
            title: "Playlists",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
          }}
        />
        <Stack.Screen
          name="offline"
          options={{
            title: "Offline",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
          }}
        />
        {playlistScreens(colors)}
        {flowScreens(colors)}
        {artistScreens(colors)}
        <Stack.Screen
          name="blocklist"
          options={{
            title: "Blocklist",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.blocklist, colors),
          }}
        />
        {/* A tab left out of the bar opens here from a Library row. */}
        <Stack.Screen
          name="discover"
          options={{
            title: "Discover",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
          }}
        />
        {discoverScreens(colors)}
        <Stack.Screen
          name="flows"
          options={{
            title: "Flows",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
          }}
        />
        <Stack.Screen
          name="activity"
          options={{
            title: "Activity",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
          }}
        />
      </TabStack>
    </MiniPlayerHost>
  );
}
