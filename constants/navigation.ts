import { isLiquidGlassAvailable } from "expo-glass-effect";

import { IS_IOS } from "@/constants/platform";

/**
 * Liquid Glass (iOS 26+) supplies translucent backings for headers and tab bars
 * automatically. On iOS 18 and earlier there is no glass, so those bars need an
 * explicit background or content scrolls under a bare bar.
 */
export const HAS_LIQUID_GLASS = IS_IOS && isLiquidGlassAvailable();

/**
 * On iOS, stack headers sit above native large-title behavior, so we let the
 * background show through. On iOS 26+ the Liquid Glass design supplies the
 * header backing automatically, but on iOS 18 and earlier a transparent header
 * has no blur or background — content scrolls under a bare bar. There we add a
 * native blur effect so large titles and search bars stay legible. On Android,
 * the header is opaque by default.
 */
const TRANSPARENT_HEADER = IS_IOS
  ? {
      headerTransparent: true,
      headerStyle: { backgroundColor: "transparent" },
      ...(HAS_LIQUID_GLASS
        ? {}
        : { headerBlurEffect: "systemChromeMaterial" as const }),
    }
  : {};

/**
 * Android inflates the header search view once per fragment and never
 * re-resolves its theme colors when `Appearance.setColorScheme` changes the
 * app theme (no activity recreation, so the cached view keeps the old
 * palette and can render invisible). Driving the colors from JS re-applies
 * them on every theme change. iOS re-themes natively; it uses `textColor`
 * and ignores the two Android-only props.
 */
function searchBarColors(colors: { text: string; subtle: string }) {
  return {
    textColor: colors.text,
    hintTextColor: colors.subtle,
    headerIconColor: colors.text,
  } as const;
}

/** Placeholders for the tabs' header search bars. */
export const SEARCH_PLACEHOLDERS = {
  library: "Find in Library",
  artists: "Search artists...",
  albums: "Search albums and artists",
  songs: "Search songs, albums and artists",
  genres: "Search genres",
  favorites: "Search favorites",
  blocklist: "Search for an artist",
  artistAlbums: "Search albums",
  artistReleases: "Search releases",
  artistSongs: "Search songs",
  playlist: "Search this playlist",
  flow: "Search this flow",
  nearbyShows: "Search artists or events",
  exploreGenres: "Search genres",
  explorePlaylists: "Filter playlists",
  search: "Artists, songs, playlists, #tags...",
} as const;

type SearchBarShape = {
  /**
   * On iOS 26+, a nav bar button until tapped. Earlier iOS keeps the bar
   * under the header.
   */
  asButton?: boolean;
};

// Off the toolbar, or an iPhone moves the button to the bottom of the screen.
const SEARCH_BUTTON = HAS_LIQUID_GLASS
  ? ({ placement: "integratedButton", allowToolbarIntegration: false } as const)
  : {};

function headerSearchBar(
  placeholder: string,
  colors: { text: string; subtle: string },
  { asButton = false }: SearchBarShape = {},
) {
  return {
    placeholder,
    hideWhenScrolling: false,
    autoCapitalize: "none",
    ...searchBarColors(colors),
    ...(asButton ? SEARCH_BUTTON : {}),
  } as const;
}

export type LayoutSearchBar = ReturnType<typeof headerSearchBar>;

/**
 * A route's search bar. iOS sizes a pushed screen's header as the screen
 * appears. A search bar that joins after that, as one does on a screen still
 * loading its data, moves the page down, collapses the large title and can
 * leave empty space above the first row. Declared in the layout, the bar is in
 * the header from the first frame, and the screen's `HeaderSearchBar` takes the
 * same look from `searchBar` and replaces it in place with its handlers.
 * Android keeps search in the toolbar, so nothing moves, and swapping its
 * options can drop the search icon: there the screen's bar stands alone.
 */
export function layoutSearchBar(
  placeholder: string,
  colors: { text: string; subtle: string },
  shape?: SearchBarShape,
) {
  const searchBar = headerSearchBar(placeholder, colors, shape);
  return {
    searchBar,
    ...(IS_IOS ? { headerSearchBarOptions: searchBar } : {}),
  };
}

/**
 * The space iOS leaves under a header's search bar before the page starts,
 * measured on an iPhone at 10 points. A row right under the bar takes this off
 * its top padding, so the bar is as far from it as the next row is. Android's
 * search sits in the toolbar and leaves none.
 */
export const SEARCH_BAR_BOTTOM_GAP = IS_IOS ? 10 : 0;

type ThemeColors = { background: string; text: string; subtle: string };

/**
 * The screen options every tab's stack starts from. React Native's scroll
 * views only inset the top and bottom safe areas, so `sidePadding` (from
 * `useSidePadding`) keeps rows out from under the iPhone Duo's side rail.
 */
export function stackScreenOptions(
  colors: ThemeColors,
  sidePadding: { paddingLeft: number; paddingRight: number },
) {
  return {
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.text,
    contentStyle: sidePadding,
    ...TRANSPARENT_HEADER,
  };
}

/**
 * An iOS header the content starts below. Under a tab, react-native-screens
 * turns a list's `never` inset into `automatic`, which the reorder drag misreads.
 */
export function opaqueHeaderOptions(colors: ThemeColors) {
  return IS_IOS
    ? {
        headerTransparent: false,
        headerStyle: { backgroundColor: colors.background },
        headerBlurEffect: "none" as const,
      }
    : {};
}

/**
 * How far in from the left of a page of song rows a swipe still goes back.
 * The rows take swipes that start further in, to queue their songs.
 */
export const BACK_SWIPE_STRIP = 48;

/** A detail page that draws its own title in its content. */
export const DETAIL_SCREEN_OPTIONS = {
  headerTitle: "",
  headerBackButtonDisplayMode: "minimal",
} as const;

/**
 * A detail page whose art runs under the side rail, as the album's cover tint
 * and the artist's photo do. It pads its own content with `useSidePadding`.
 */
export const FULL_BLEED_SCREEN_OPTIONS = {
  ...DETAIL_SCREEN_OPTIONS,
  contentStyle: {},
} as const;

export const TOP_TRACKS_SCREEN_OPTIONS = {
  title: "Top Tracks",
  headerLargeTitleEnabled: true,
  headerBackButtonDisplayMode: "minimal",
} as const;

/** An artist's songs saved on the phone, opened from the page offline. */
export const SAVED_ARTIST_SONGS_SCREEN_OPTIONS = {
  ...TOP_TRACKS_SCREEN_OPTIONS,
  title: "Saved Songs",
} as const;

/** An artist's Library songs, opened from Show All on the artist page. */
export function artistSongsScreenOptions(colors: ThemeColors) {
  return {
    title: "Songs",
    headerLargeTitleEnabled: true,
    headerBackButtonDisplayMode: "minimal" as const,
    ...layoutSearchBar(SEARCH_PLACEHOLDERS.artistSongs, colors),
  };
}

/** One artist's favorite albums and songs, opened from its Favorites row. */
export function artistFavoritesScreenOptions(colors: ThemeColors) {
  return {
    title: "Favorites",
    headerLargeTitleEnabled: true,
    headerBackButtonDisplayMode: "minimal" as const,
    ...layoutSearchBar(SEARCH_PLACEHOLDERS.favorites, colors),
  };
}

/**
 * An artist's Albums or Releases list, titled by the category it was opened
 * from.
 */
export function artistListScreenOptions(
  list: "albums" | "releases",
  colors: ThemeColors,
) {
  return ({ route }: { route: { params?: object } }) => ({
    title:
      (route.params as { title?: string } | undefined)?.title ??
      (list === "albums" ? "Albums" : "Releases"),
    headerLargeTitleEnabled: true,
    headerBackButtonDisplayMode: "minimal" as const,
    ...layoutSearchBar(
      list === "albums"
        ? SEARCH_PLACEHOLDERS.artistAlbums
        : SEARCH_PLACEHOLDERS.artistReleases,
      colors,
    ),
  });
}

/**
 * iOS 26+ Liquid Glass tab bars stay translucent at the scroll edge by design.
 * On iOS 18 and earlier that leaves the bar with no backing, so scrolled
 * content (e.g. artist artwork) bleeds into the tabs. Pinning the bar's
 * background at the scroll edge restores a solid tab bar there.
 */
export const TAB_BAR_BACKGROUND = HAS_LIQUID_GLASS
  ? {}
  : { disableTransparentOnScrollEdge: true };
