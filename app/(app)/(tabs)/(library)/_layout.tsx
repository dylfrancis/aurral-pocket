import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import {
  DETAIL_SCREEN_OPTIONS,
  FULL_BLEED_SCREEN_OPTIONS,
  SEARCH_PLACEHOLDERS,
  artistListScreenOptions,
  TOP_TRACKS_SCREEN_OPTIONS,
  artistFavoritesScreenOptions,
  artistSongsScreenOptions,
  layoutSearchBar,
  opaqueHeaderOptions,
  stackScreenOptions,
} from "@/constants/navigation";
import { Stack } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

export default function LibraryLayout() {
  const colors = useColors();
  const sidePadding = useSidePadding();

  return (
    <MiniPlayerHost>
      <Stack screenOptions={stackScreenOptions(colors, sidePadding)}>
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
        <Stack.Screen name="playlist/[id]" options={DETAIL_SCREEN_OPTIONS} />
        <Stack.Screen name="flow/[id]" options={DETAIL_SCREEN_OPTIONS} />
        <Stack.Screen
          name="playlist-edit"
          options={{
            title: "Edit Playlist",
            headerBackButtonDisplayMode: "minimal",
            // The screen draws Cancel there.
            headerBackVisible: false,
            presentation: "card",
            ...opaqueHeaderOptions(colors),
          }}
        />
        <Stack.Screen
          name="artist/[mbid]"
          options={FULL_BLEED_SCREEN_OPTIONS}
        />
        <Stack.Screen name="album/[ref]" options={FULL_BLEED_SCREEN_OPTIONS} />
        <Stack.Screen name="release/[mbid]" options={DETAIL_SCREEN_OPTIONS} />
        <Stack.Screen
          name="artist/albums"
          options={artistListScreenOptions("albums", colors)}
        />
        <Stack.Screen
          name="artist/releases"
          options={artistListScreenOptions("releases", colors)}
        />
        <Stack.Screen
          name="artist/top-tracks"
          options={TOP_TRACKS_SCREEN_OPTIONS}
        />
        <Stack.Screen
          name="artist/songs"
          options={artistSongsScreenOptions(colors)}
        />
        <Stack.Screen
          name="artist/favorites"
          options={artistFavoritesScreenOptions(colors)}
        />
        <Stack.Screen
          name="blocklist"
          options={{
            title: "Blocklist",
            headerLargeTitleEnabled: true,
            headerBackButtonDisplayMode: "minimal",
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.blocklist, colors),
          }}
        />
      </Stack>
    </MiniPlayerHost>
  );
}
