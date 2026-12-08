jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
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
import { SearchLayoutScreen } from "@/components/settings/SearchLayoutScreen";

const layout = (...on: string[]) =>
  ["tags", "artists", "albums", "songs", "playlists"].map((id) => ({
    id,
    enabled: on.includes(id),
  }));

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

const store = (entries: ReturnType<typeof layout>) =>
  AsyncStorage.setItem(`searchLayout:${mockUser.id}`, JSON.stringify(entries));

async function press(title: string) {
  await act(async () => {
    await fireEvent.press(screen.getByText(title));
  });
}

async function saved() {
  await press("Save");
  return JSON.parse(
    (await AsyncStorage.getItem(`searchLayout:${mockUser.id}`)) ?? "null",
  );
}

// The layout is kept for the session per account, so each test signs in as a
// new one.
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockUser.id += 1;
  mockCanAccessPlaylists = true;
});

it("keeps the last section on", async () => {
  await store(layout("albums", "songs"));
  await render(<SearchLayoutScreen />);
  expect(isDisabled("Songs")).toBe(false);

  await flip("Albums", false);
  expect(isDisabled("Songs")).toBe(true);
  expect(isDisabled("Albums")).toBe(false);

  expect(await saved()).toEqual(layout("songs"));
});

it("leaves out Playlists without playlist access, keeping its switch", async () => {
  mockCanAccessPlaylists = false;
  await store(layout("tags", "artists", "albums", "songs"));
  await render(<SearchLayoutScreen />);

  expect(screen.queryByLabelText(/^Playlists, /)).toBeNull();
  await flip("Tags", false);
  await press("Reset to Default");
  expect(screen.queryByLabelText(/^Playlists, /)).toBeNull();

  expect(await saved()).toEqual(layout("tags", "artists", "albums", "songs"));
});

it("turns the rest on when Playlists was the only one and access is gone", async () => {
  mockCanAccessPlaylists = false;
  await store(layout("playlists"));
  await render(<SearchLayoutScreen />);

  expect(screen.getAllByLabelText(/, enabled$/)).toHaveLength(4);
});
