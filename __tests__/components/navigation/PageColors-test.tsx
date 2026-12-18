const mockUser = { id: 1 };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ isUserResolved: true, user: mockUser }),
}));

// The accents below are used as they are on a dark background.
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "dark",
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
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

import { useLayoutEffect, type ReactNode } from "react";
import { View } from "react-native";
import { Stack, router } from "expo-router";
import { act, renderRouter } from "expo-router/testing-library";
import TabsLayout from "@/app/(app)/(tabs)/_layout";
import { TabStack } from "@/components/navigation/TabStack";
import { useColors } from "@/hooks/use-colors";
import type { HexColor } from "@/lib/color";
import { setAccent } from "@/lib/theme/store";

/** What was drawn, and when it was on screen, in order. */
let events: string[];

function useLog(name: string) {
  const { brand } = useColors();
  events.push(`${name} drawn`);
  useLayoutEffect(() => {
    events.push(`${name} done in ${brand}`);
  }, [brand, name]);
}

function Page({ name }: { name: string }) {
  useLog(name);
  return <View />;
}

function Dock({ tab }: { tab: string }) {
  useLog(`${tab}'s dock`);
  return <View />;
}

// The React Compiler, which Jest goes without, keeps these the same each time
// the router runs a route.
const DISCOVER = <Page name="Discover" />;
const KEEP_EXPLORING = <Page name="Keep Exploring" />;
const LIBRARY = <Page name="Library" />;
const DISCOVER_DOCK = <Dock tab="Discover" />;
const LIBRARY_DOCK = <Dock tab="Library" />;

function TabLayout({ dock }: { dock: ReactNode }) {
  return (
    <>
      <TabStack>
        <Stack.Screen name="index" />
      </TabStack>
      {dock}
    </>
  );
}

async function openTabs() {
  await renderRouter(
    {
      "(app)/_layout": () => <Stack screenOptions={{ headerShown: false }} />,
      "(app)/(tabs)/_layout": TabsLayout,
      "(app)/(tabs)/(discover)/_layout": () => (
        <TabLayout dock={DISCOVER_DOCK} />
      ),
      "(app)/(tabs)/(discover)/index": () => DISCOVER,
      "(app)/(tabs)/(discover)/keep-exploring": () => KEEP_EXPLORING,
      "(app)/(tabs)/(library)/_layout": () => <TabLayout dock={LIBRARY_DOCK} />,
      "(app)/(tabs)/(library)/index": () => LIBRARY,
    },
    { initialUrl: "/" },
  );
}

async function changeAccent(accent: HexColor) {
  events = [];
  await act(async () => setAccent(accent));
}

beforeEach(() => {
  events = [];
});

it("finishes the tab on screen before it starts on another", async () => {
  await openTabs();
  expect(events).toContain("Library drawn");

  await changeAccent("#84cc16");

  expect(events).toEqual([
    "Discover drawn",
    "Discover's dock drawn",
    "Discover done in #84cc16",
    "Discover's dock done in #84cc16",
    "Library drawn",
    "Library's dock drawn",
    "Library done in #84cc16",
    "Library's dock done in #84cc16",
  ]);
});

it("finishes a stack's top page before it starts on the ones under it", async () => {
  await openTabs();
  await act(async () => router.push("/(app)/(tabs)/(discover)/keep-exploring"));

  await changeAccent("#c3a6ff");

  const top = events.indexOf("Keep Exploring done in #c3a6ff");
  expect(top).toBeGreaterThan(-1);
  expect(events.filter((event) => event === "Discover drawn")).toHaveLength(1);
  expect(events.indexOf("Discover drawn")).toBeGreaterThan(top);
});
