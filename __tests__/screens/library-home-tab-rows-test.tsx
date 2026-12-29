const mockUser = { id: 1 };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

jest.mock("@/lib/player/player", () => ({
  playQueueFrom: jest.fn(),
  usePlaybackStateOf: () => null,
}));

jest.mock("@/hooks/library/use-library-view", () =>
  require("@/test-support/library-view"),
);

jest.mock("@/components/player/MiniPlayerHost", () => ({
  MiniPlayerHost: ({ children }: { children: React.ReactNode }) => children,
}));

// The home's album rails draw Reanimated skeletons, which renderRouter's mock
// can't run. No test here reads them.
jest.mock("@/components/library/LibraryAlbumRail", () => ({
  LibraryAlbumRail: () => null,
}));

import React from "react";
import { Text } from "react-native";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import LibraryLayout from "@/app/(app)/(tabs)/(library)/_layout";
import LibraryHome from "@/app/(app)/(tabs)/(library)/index";
import type { TabBarEntry } from "@/lib/tab-bar";

const OtherRoute = () => null;
const PlainStack = () => <Stack screenOptions={{ headerShown: false }} />;

// Every other screen the layout names, so it finds each route.
const OTHER_ROUTES = [
  "artists",
  "albums",
  "songs",
  "genres",
  "genre/[genre]",
  "favorites",
  "playlists",
  "offline",
  "blocklist",
  "playlist/[id]",
  "playlist-edit",
  "flow/[id]",
  "flow-edit",
  "artist/[mbid]",
  "album/[ref]",
  "release/[mbid]",
  "artist/albums",
  "artist/releases",
  "artist/top-tracks",
  "artist/songs",
  "artist/saved-songs",
  "artist/favorites",
  "list/[kind]",
  "editorial/[provider]/[id]",
  "browse/[group]",
  "trending/[chart]",
  "tag-results",
  "releases",
  "nearby-shows",
];

const FAVORITES_AND_RECENT: TabBarEntry[] = [
  { id: "favorites", enabled: true },
  { id: "library", enabled: true },
  { id: "recent", enabled: true },
  { id: "activity", enabled: false },
  { id: "playlists", enabled: false },
  { id: "discover", enabled: false },
  { id: "flow", enabled: false },
  { id: "offline", enabled: false },
];

async function openLibrary() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const library = {
    _layout: LibraryLayout,
    index: LibraryHome,
    discover: () => <Text>Discover, under Library</Text>,
    flows: () => <Text>Flows, under Library</Text>,
    activity: () => <Text>Activity, under Library</Text>,
    ...Object.fromEntries(OTHER_ROUTES.map((route) => [route, OtherRoute])),
  };
  // The rows open Library's own routes by their full path.
  return renderRouter(
    {
      "(app)/_layout": PlainStack,
      "(app)/(tabs)/_layout": PlainStack,
      ...Object.fromEntries(
        Object.entries(library).map(([route, screen]) => [
          `(app)/(tabs)/(library)/${route}`,
          screen,
        ]),
      ),
    },
    {
      initialUrl: "/",
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

// The bar is kept for the session per account, so each test signs in as a
// new one.
beforeEach(async () => {
  await AsyncStorage.clear();
  mockUser.id += 1;
});

it("lists the tabs left out of the bar first, in its order, and opens them in Library", async () => {
  await AsyncStorage.setItem(
    `tabBar:${mockUser.id}`,
    JSON.stringify(FAVORITES_AND_RECENT),
  );
  const library = await openLibrary();

  const rows = await screen.findAllByText(
    /^(Activity|Discover|Flows|Artists)$/,
  );
  expect(rows.map((row) => row.props.children)).toEqual([
    "Activity",
    "Discover",
    "Flows",
    "Artists",
  ]);

  await fireEvent.press(screen.getByText("Activity"));

  expect(await screen.findByText("Activity, under Library")).toBeTruthy();
  expect(library.getPathname()).toBe("/activity");
});

it("lists no tab rows with the default bar", async () => {
  await openLibrary();

  expect(await screen.findByText("Artists")).toBeTruthy();
  expect(screen.queryByText("Discover")).toBeNull();
  expect(screen.queryByText("Activity")).toBeNull();
});
