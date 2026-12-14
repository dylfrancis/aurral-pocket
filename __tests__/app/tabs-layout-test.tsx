const mockUser = { id: 1 };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ isUserResolved: true, user: mockUser }),
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "dark",
}));

jest.mock("@/lib/player/player", () => ({
  useHasQueue: () => false,
}));

// Android's tab icons load Material Symbols by name, which needs the native
// module.
jest.mock("expo-symbols", () => ({
  unstable_getMaterialSymbolSourceAsync: () => new Promise(() => {}),
}));

// Draws with Reanimated, which renderRouter's own mock can't run. Nothing is
// queued here, so it never shows.
jest.mock("@/components/player/MiniPlayerAccessory", () => ({
  MiniPlayerAccessory: () => null,
}));

import React from "react";
import { View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { act, renderRouter, waitFor } from "expo-router/testing-library";
import AsyncStorage from "@react-native-async-storage/async-storage";
import TabsLayout from "@/app/(app)/(tabs)/_layout";
import { tabHomeHref, type TabBarEntry, type TabId } from "@/lib/tab-bar";

const Where = () => <View />;

/** Every tab home that was on screen, in order. */
let shownHomes: string[] = [];

function Home({ tab }: { tab: string }) {
  const isFocused = useIsFocused();
  React.useEffect(() => {
    if (isFocused) shownHomes.push(tab);
  }, [isFocused, tab]);
  return <View />;
}

const StackLayout = () => <Stack screenOptions={{ headerShown: false }} />;

const TREE = {
  "(app)/_layout": StackLayout,
  "(app)/(tabs)/_layout": TabsLayout,
  "(app)/(tabs)/(discover)/_layout": StackLayout,
  "(app)/(tabs)/(discover)/index": () => <Home tab="discover" />,
  "(app)/(tabs)/(library)/_layout": StackLayout,
  "(app)/(tabs)/(library)/index": () => <Home tab="library" />,
  "(app)/(tabs)/(library)/genres": Where,
  "(app)/(tabs)/(flow)/_layout": StackLayout,
  "(app)/(tabs)/(flow)/index": Where,
  "(app)/(tabs)/(activity)/_layout": StackLayout,
  "(app)/(tabs)/(activity)/queue": Where,
  "(app)/(tabs)/(favorites)/_layout": StackLayout,
  "(app)/(tabs)/(favorites)/index": () => <Home tab="favorites" />,
  "(app)/(tabs)/(search)/_layout": StackLayout,
  "(app)/(tabs)/(search)/index": Where,
};

function storeBar(on: TabId[]) {
  const entries: TabBarEntry[] = [
    ...on.map((id) => ({ id, enabled: true })),
    ...(["discover", "library", "flow", "activity", "favorites"] as const)
      .filter((id) => !on.includes(id))
      .map((id) => ({ id, enabled: false })),
  ];
  return AsyncStorage.setItem(`tabBar:${mockUser.id}`, JSON.stringify(entries));
}

/** Opens the app at `url` and reads where it is. */
async function open(url: string) {
  const app = await renderRouter(TREE, { initialUrl: url });
  return () => app.getSegments().join("/");
}

// The bar is kept for the session per account, so each test signs in as a
// new one.
beforeEach(async () => {
  await AsyncStorage.clear();
  mockUser.id += 1;
  shownHomes = [];
});

it("opens on Discover with the default bar", async () => {
  const where = await open("/");

  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(discover)"));
});

it("opens on the bar's first tab when Discover has moved along", async () => {
  await storeBar(["favorites", "discover", "library"]);
  const where = await open("/");

  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(favorites)"));
  // Discover's path is where the app opens, but its page never shows.
  expect(shownHomes).toEqual(["favorites"]);
});

it("opens on the bar's first tab when Discover is left out", async () => {
  await storeBar(["favorites", "library"]);
  const where = await open("/");

  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(favorites)"));
});

it("opens Activity on its Queue when it leads the bar", async () => {
  await storeBar(["activity", "discover", "library"]);
  const where = await open("/");

  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(activity)/queue"));
});

it("stays where a link opened the app", async () => {
  await storeBar(["favorites", "discover", "library"]);
  const where = await open("/genres");

  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(library)/genres"));
});

it.each<[string, TabId[]]>([
  ["discover", ["discover", "library", "flow"]],
  ["favorites", ["favorites", "discover", "flow"]],
  ["discover", ["discover", "library", "activity"]],
  ["library", ["library", "activity"]],
])("opens on %s, first in the bar, after signing in", async (first, bar) => {
  await storeBar(bar);
  const opened: string[] = [];
  let signIn!: () => void;
  function Root() {
    const [signedIn, setSignedIn] = React.useState(false);
    const segments = useSegments().join("/");
    React.useEffect(() => {
      signIn = () => setSignedIn(true);
    }, []);
    React.useEffect(() => {
      opened.push(segments);
    }, [segments]);
    return (
      <Stack>
        <Stack.Protected guard={!signedIn} redirectTo={tabHomeHref("discover")}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn} redirectTo="/login">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    );
  }
  const app = await renderRouter(
    {
      ...TREE,
      _layout: Root,
      "(auth)/_layout": StackLayout,
      "(auth)/login": Where,
    },
    { initialUrl: "/" },
  );
  expect(app.getPathname()).toBe("/login");

  await act(async () => signIn());

  await waitFor(() =>
    expect(app.getSegments().join("/")).toBe(`(app)/(tabs)/(${first})`),
  );
  // Passing through Flows would show it for a moment.
  expect(opened).not.toContain("(app)/(tabs)/(flow)");
  expect(shownHomes).toEqual([first]);
});

it.each<[string, TabId[]]>([
  ["left out", ["favorites", "library"]],
  ["further along", ["favorites", "library", "discover"]],
])("goes back to the bar's first tab with Discover %s", async (_where, bar) => {
  await storeBar(bar);
  const where = await open("/");
  await waitFor(() => expect(where()).toBe("(app)/(tabs)/(favorites)"));
  await act(async () => router.navigate("/(app)/(tabs)/(library)"));
  expect(where()).toBe("(app)/(tabs)/(library)");

  await act(async () => router.back());

  expect(where()).toBe("(app)/(tabs)/(favorites)");
});
