jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("@expo/material-symbols/mic.xml", () => "Mic");
jest.mock("@expo/material-symbols/radio.xml", () => "Radio");

const mockPush = jest.fn();
// The Settings button reads the accounts, which this screen has no part in.
jest.mock("@/components/navigation/SettingsToolbar", () => ({
  SettingsToolbar: () => null,
}));

jest.mock("expo-router", () => ({
  Stack: {
    Screen: () => null,
    Toolbar: Object.assign(() => null, {
      Button: () => null,
      Menu: () => null,
      MenuAction: () => null,
    }),
  },
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
}));

jest.mock("@/components/discover/ForYouTab", () => {
  const { Text } = require("react-native");
  return {
    ForYouTab: ({ onShowNewReleases }: { onShowNewReleases: () => void }) => (
      <Text testID="tab-forYou" onPress={onShowNewReleases} />
    ),
  };
});

let mockExploreBuilds = 0;
jest.mock("@/components/discover/ExploreTab", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    ExploreTab: () => {
      // Runs once per mount; a remount would count again.
      React.useState(() => ++mockExploreBuilds);
      return <Text testID="tab-explore" />;
    },
  };
});

jest.mock("@/components/discover/NewReleasesTab", () => {
  const { Text } = require("react-native");
  return {
    NEW_RELEASES_EDGE_PADDING: 16,
    RELEASE_WINDOW_OPTIONS: [],
    NewReleasesTab: () => <Text testID="tab-newReleases" />,
  };
});

// The real pills are SwiftUI and Compose views.
jest.mock("@/components/discover/DiscoverTabs", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  const { DISCOVER_TABS } = jest.requireActual(
    "@/components/discover/discover-tabs",
  );
  return {
    DiscoverTabs: ({
      selected,
      onSelect,
    }: {
      selected: string;
      onSelect: (tab: string) => void;
    }) =>
      React.createElement(
        View,
        null,
        DISCOVER_TABS.map((tab: { id: string; label: string }) =>
          React.createElement(
            Pressable,
            {
              key: tab.id,
              accessibilityRole: "tab",
              accessibilityState: { selected: tab.id === selected },
              onPress: () => onSelect(tab.id),
            },
            React.createElement(Text, null, tab.label),
          ),
        ),
      ),
  };
});

jest.mock("@/hooks/discover/use-your-radio", () => ({
  useYourRadio: () => ({ start: jest.fn(), isStarting: false }),
}));

jest.mock("@/components/discover/TrendingCharts", () => {
  const { Text } = require("react-native");
  return { TrendingCharts: () => <Text testID="tab-trending" /> };
});

jest.mock("@/components/shazam", () => ({
  ShazamSheet: () => null,
}));

const mockInvalidateQueries = jest.fn(() => Promise.resolve());
const mockResetQueries = jest.fn(() => Promise.resolve());
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: mockInvalidateQueries,
    resetQueries: mockResetQueries,
  }),
}));

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import DiscoverScreen from "@/app/(app)/(tabs)/(discover)/index";
import { discoverKeys } from "@/lib/query-keys";

beforeEach(() => {
  jest.clearAllMocks();
});

async function pullToRefresh() {
  // React Native's jest mock keeps the mounted control, not its props, in
  // the host tree.
  const { RefreshControl } = require("react-native");
  await act(() => RefreshControl.latestRef.props.onRefresh());
}

describe("DiscoverScreen tabs", () => {
  it("opens on For You and swaps in each tab's content", async () => {
    await render(<DiscoverScreen />);
    expect(screen.getByRole("tab", { name: "For You" }).props).toMatchObject({
      accessibilityState: { selected: true },
    });
    expect(screen.getByTestId("tab-forYou")).toBeTruthy();

    await fireEvent.press(screen.getByText("Trending"));
    expect(screen.getByTestId("tab-trending")).toBeTruthy();
    expect(screen.queryByTestId("tab-forYou")).toBeNull();

    await fireEvent.press(screen.getByText("Explore"));
    expect(screen.getByTestId("tab-explore")).toBeTruthy();
    expect(screen.queryByTestId("tab-trending")).toBeNull();
  });

  // Explore's search field is native, out of React Native's reach.
  it("closes the keyboard when the tab changes", async () => {
    await render(<DiscoverScreen />);
    jest.mocked(KeyboardController.dismiss).mockClear();

    await fireEvent.press(screen.getByText("Explore"));

    expect(KeyboardController.dismiss).toHaveBeenCalled();
  });

  it("keeps a tab built while another one shows", async () => {
    mockExploreBuilds = 0;
    await render(<DiscoverScreen />);

    await fireEvent.press(screen.getByText("Explore"));
    await fireEvent.press(screen.getByText("Trending"));
    await fireEvent.press(screen.getByText("Explore"));

    expect(screen.getByTestId("tab-explore")).toBeTruthy();
    expect(mockExploreBuilds).toBe(1);
  });

  it("opens New Releases from For You's release row", async () => {
    await render(<DiscoverScreen />);

    await fireEvent.press(screen.getByTestId("tab-forYou"));

    expect(screen.getByTestId("tab-newReleases")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: "New Releases" }).props,
    ).toMatchObject({ accessibilityState: { selected: true } });
  });

  it.each([
    ["Trending", [discoverKeys.trending()]],
    ["Explore", [discoverKeys.exploreAll(), discoverKeys.community()]],
    ["New Releases", [discoverKeys.releaseFeed("released")]],
  ] as const)(
    "reloads only the open tab on pull to refresh in %s",
    async (tab, keys) => {
      await render(<DiscoverScreen />);
      await fireEvent.press(screen.getByText(tab));

      await pullToRefresh();

      expect(mockInvalidateQueries.mock.calls).toEqual(
        keys.map((queryKey) => [{ queryKey }]),
      );
    },
  );

  it("reloads every For You row on pull to refresh", async () => {
    await render(<DiscoverScreen />);

    await pullToRefresh();

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: discoverKeys.discovery(),
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: discoverKeys.nearbyShows(),
    });
    expect(mockInvalidateQueries).not.toHaveBeenCalledWith({
      queryKey: discoverKeys.trending(),
    });
    // Its pages load only when asked, so a failed one starts over.
    expect(mockResetQueries).toHaveBeenCalledWith({
      queryKey: discoverKeys.exploreArtistsAll(),
    });
  });
});
