import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { NativeSyntheticEvent } from "react-native";
import type { SearchBarTextEventData } from "react-native-screens";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { Stack, useRouter, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import { LibraryAlbumRail } from "@/components/library/LibraryAlbumRail";
import {
  LibrarySearchResults,
  isLibrarySearchQuery,
} from "@/components/library/LibrarySearchResults";
import { Text } from "@/components/ui/Text";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { LIBRARY_ROW_ROUTES, useTabBarLayout } from "@/hooks/use-tab-bar";
import { preloadLibraryViews } from "@/hooks/library/use-library-view";
import {
  readShuffleSongs,
  songListContext,
  usePlayLibrarySongs,
} from "@/hooks/library/use-play-library-songs";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { SEARCH_PLACEHOLDERS, headerSearchBar } from "@/constants/navigation";
import { nativeIcon } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { useIsOffline } from "@/lib/offline/network";
import { TAB_LABELS, libraryRowTabs, type LibraryRowTab } from "@/lib/tab-bar";

type Category = {
  icon: IconKey;
  label: string;
  route: Href;
  requiresPlaylistAccess?: boolean;
};

/**
 * The category rows need no read, so they paint at once however large the
 * Library is, and work with no connection.
 */
const CATEGORIES: Category[] = [
  { icon: "artist", label: "Artists", route: "/artists" },
  { icon: "album", label: "Albums", route: "/albums" },
  { icon: "song", label: "Songs", route: "/songs" },
  { icon: "genre", label: "Genres", route: "/genres" },
  { icon: "favorite", label: "Favorites", route: "/favorites" },
  {
    icon: "playlist",
    label: "Playlists",
    route: "/playlists",
    requiresPlaylistAccess: true,
  },
  // Reads only the phone, so it's the way in with no connection.
  { icon: "saveOffline", label: "Offline", route: "/offline" },
];

/** A tab left out of the bar opens from a row at the top. */
const TAB_ROW_ICONS = {
  discover: "discover",
  flow: "flow",
  activity: "activity",
} as const satisfies Record<LibraryRowTab, IconKey>;

const ICON_SIZE = 22;
const LIBRARY_SHUFFLE = songListContext("Library");

export default function LibraryScreen() {
  const router = useRouter();
  const colors = useColors();
  const hasPermission = useHasPermission();
  const canAccessPlaylists = hasPermission("accessPlaylists");
  const { entries: tabBar } = useTabBarLayout();
  const categories = [
    ...libraryRowTabs(tabBar, canAccessPlaylists).map((id): Category => ({
      icon: TAB_ROW_ICONS[id],
      label: TAB_LABELS[id],
      route: LIBRARY_ROW_ROUTES[id],
    })),
    ...CATEGORIES.filter(
      (category) => !category.requiresPlaylistAccess || canAccessPlaylists,
    ),
  ];
  useEffect(preloadLibraryViews, []);
  const isOffline = useIsOffline();

  // Played rails move with every play, so they reread on each return to the
  // tab. Explore stays put: the album just opened from it shouldn't vanish.
  const [playedKey, setPlayedKey] = useState(0);
  const rereadPlayed = useCallback(() => setPlayedKey((key) => key + 1), []);
  useRefreshOnFocus(rereadPlayed);

  // Stable, because a new handler rebuilds the native header.
  const { readAndPlay, isLoading: shuffleLoading } = usePlayLibrarySongs();
  const shuffleLibrary = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    void readAndPlay(() => readShuffleSongs({}), LIBRARY_SHUFFLE, {
      shuffled: true,
    });
  }, [readAndPlay]);

  // Stable, for the same reason as the shuffle handler.
  const [query, setQuery] = useState("");
  const changeQuery = useCallback(
    (e: NativeSyntheticEvent<SearchBarTextEventData>) =>
      setQuery(e.nativeEvent.text),
    [],
  );
  const cancelSearch = useCallback(() => setQuery(""), []);
  const isSearching = isLibrarySearchQuery(query);

  return (
    <>
      <Stack.SearchBar
        {...headerSearchBar(SEARCH_PLACEHOLDERS.library, colors, {
          asButton: true,
        })}
        onChangeText={changeQuery}
        onCancelButtonPress={cancelSearch}
      />
      <SettingsToolbar />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={nativeIcon("shuffle")}
          accessibilityLabel="Shuffle Library"
          disabled={isOffline || shuffleLoading}
          onPress={shuffleLibrary}
        >
          Shuffle Library
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <LibrarySearchResults query={query} />
        {/* Hidden, not unmounted, so the rails don't reread after a search. */}
        <View style={isSearching && styles.hidden}>
          {categories.map((category, index) => (
            <CategoryRow
              key={category.label}
              category={category}
              // The last row drops its separator, so the list does not end on a
              // hairline hanging under nothing.
              separator={index < categories.length - 1}
              onPress={() => router.push(category.route)}
            />
          ))}
          {/* Every rail reads the server, so none shows offline. */}
          {isOffline ? null : (
            <View style={styles.rails}>
              <LibraryAlbumRail
                title="Recently Played"
                sort="played"
                refreshKey={playedKey}
              />
              <LibraryAlbumRail
                title="Most Played"
                sort="plays"
                refreshKey={playedKey}
              />
              <LibraryAlbumRail title="Recently Added" sort="newest" />
              <LibraryAlbumRail
                title="Recently Released"
                sort="released"
                availableOnly
              />
              <LibraryAlbumRail
                title="Explore"
                sort="random"
                availableOnly
                showAll={false}
              />
            </View>
          )}
        </View>
      </ScrollView>
    </>
  );
}

function CategoryRow({
  category,
  separator,
  onPress,
}: {
  category: Category;
  separator: boolean;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { opacity: pressed ? 0.6 : 1 },
        separator && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.separator,
        },
      ]}
    >
      <AppIcon name={category.icon} size={ICON_SIZE} color={colors.brand} />
      <Text variant="body" style={[styles.label, { color: colors.text }]}>
        {category.label}
      </Text>
      <AppIcon name="chevronForward" size={18} color={colors.tertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  rails: {
    paddingTop: 20,
    gap: 20,
  },
  hidden: {
    display: "none",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingHorizontal: 16,
    gap: 14,
  },
  label: {
    flex: 1,
    fontSize: 17,
    ...Fonts.medium,
  },
});
