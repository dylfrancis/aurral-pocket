jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
}));

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockUser = { id: 1 };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ user: mockUser }),
}));

let mockCanAccessPlaylists = true;
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => mockCanAccessPlaylists,
}));

jest.mock("react-native-reorderable-list", () => {
  const React = require("react");
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      ListFooterComponent,
    }: any) =>
      React.createElement(FlatList, {
        data,
        renderItem,
        keyExtractor,
        ListHeaderComponent,
        ListFooterComponent,
      }),
    reorderItems: jest.fn(),
    useReorderableDrag: () => jest.fn(),
  };
});

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { TabBarLayoutScreen } from "@/components/settings/TabBarLayoutScreen";
import type { TabBarEntry } from "@/lib/tab-bar";

const DEFAULT_BAR: TabBarEntry[] = [
  { id: "discover", enabled: true },
  { id: "library", enabled: true },
  { id: "flow", enabled: true },
  { id: "activity", enabled: true },
  { id: "favorites", enabled: false },
  { id: "playlists", enabled: false },
  { id: "recent", enabled: false },
  { id: "offline", enabled: false },
];

/** The switch in the row whose label starts with `name`. */
function switchFor(name: string) {
  const row = screen.getByLabelText(new RegExp(`^${name}, `));
  // getByRole only recognises the iOS switch host, so it misses Android's.
  return row.queryAll((node) => node.props.accessibilityRole === "switch")[0];
}

/**
 * Whether the switch is off limits. iOS's host takes `disabled` as is;
 * Android's carries it in its accessibility state.
 */
function isDisabled(name: string) {
  const { props } = switchFor(name);
  return props.disabled === true || props.accessibilityState?.disabled === true;
}

async function flip(name: string, value: boolean) {
  await act(async () => {
    await fireEvent(switchFor(name), "valueChange", value);
  });
}

async function saved() {
  await act(async () => {
    await fireEvent.press(screen.getByText("Save"));
  });
  return JSON.parse(
    (await AsyncStorage.getItem(`tabBar:${mockUser.id}`)) ?? "null",
  );
}

// The bar is kept for the session per account, so each test signs in as a
// new one.
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockUser.id += 1;
  mockCanAccessPlaylists = true;
});

it("keeps Library on and lets no more than five tabs in, Search included", async () => {
  await render(<TabBarLayoutScreen />);

  expect(screen.getByText("Search is always in the tab bar.")).toBeTruthy();
  expect(screen.getByLabelText("Library, always on")).toBeTruthy();
  expect(isDisabled("Library")).toBe(true);
  expect(isDisabled("Favorites")).toBe(true);

  await flip("Flows", false);
  expect(isDisabled("Favorites")).toBe(false);
  await flip("Favorites", true);
  expect(isDisabled("Offline")).toBe(true);

  expect(await saved()).toEqual(
    DEFAULT_BAR.map((tab) =>
      tab.id === "flow" || tab.id === "favorites"
        ? { ...tab, enabled: !tab.enabled }
        : tab,
    ),
  );
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("leaves out Flows and Playlists without playlist access, keeping their switches", async () => {
  mockCanAccessPlaylists = false;
  await render(<TabBarLayoutScreen />);

  expect(screen.queryByLabelText(/^Flows, /)).toBeNull();
  expect(screen.queryByLabelText(/^Playlists, /)).toBeNull();
  await flip("Favorites", true);

  expect(await saved()).toEqual(
    DEFAULT_BAR.map((tab) =>
      tab.id === "favorites" ? { ...tab, enabled: true } : tab,
    ),
  );
});

it("puts the default bar back on Reset to Default", async () => {
  await AsyncStorage.setItem(
    `tabBar:${mockUser.id}`,
    JSON.stringify([...DEFAULT_BAR].reverse()),
  );
  await render(<TabBarLayoutScreen />);

  await act(async () => {
    await fireEvent.press(screen.getByText("Reset to Default"));
  });

  expect(await saved()).toEqual(DEFAULT_BAR);
});
