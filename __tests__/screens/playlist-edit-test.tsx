jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  api: {
    defaults: { baseURL: "http://server/api" },
    get: jest.fn(),
    put: jest.fn(),
    post: jest.fn(),
  },
}));

let mockUser: { id: number; role: "admin" | "user" };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ serverUrl: "http://server", token: "t", user: mockUser }),
}));

const mockBack = jest.fn();
jest.mock("expo-router", () => {
  const { Pressable, Text } = require("react-native");
  const shared = require("@/test-support/expo-router-stack");
  const Button = ({
    children,
    disabled,
    onPress,
  }: {
    children: string;
    disabled?: boolean;
    onPress?: () => void;
  }) => (
    <Pressable
      accessibilityRole="button"
      onPress={disabled ? undefined : onPress}
    >
      <Text>{children}</Text>
    </Pressable>
  );
  return {
    ...shared,
    Stack: {
      ...shared.Stack,
      Toolbar: Object.assign((props: object) => shared.Stack.Toolbar(props), {
        ...shared.Stack.Toolbar,
        Button,
      }),
    },
    useRouter: () => ({ back: mockBack }),
    useLocalSearchParams: () => ({ id: "pl-1" }),
  };
});

// The list's drag callbacks run on the UI thread, then hand work back.
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: () => void) => fn(),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Heavy: "heavy" },
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The list's drag runs on Reanimated, which Jest can't. The stand-in lists the
// rows and hands out the reorder its drag would report.
let mockReorder: (event: { from: number; to: number }) => void;
let mockDrag: { start: () => void; changeIndex: () => void };
jest.mock("react-native-reorderable-list", () => {
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: ({ onReorder, onDragStart, onIndexChange, ...props }: any) => {
      mockReorder = onReorder;
      mockDrag = { start: onDragStart, changeIndex: onIndexChange };
      return <FlatList {...props} />;
    },
    reorderItems: jest.requireActual(
      "react-native-reorderable-list/lib/commonjs/utils",
    ).reorderItems,
    useReorderableDrag: () => jest.fn(),
  };
});

// The header's Save is native on each platform.
jest.mock("@/components/ui/SaveToolbar", () => {
  const { Pressable, Text } = require("react-native");
  return {
    SaveToolbar: ({
      disabled,
      onPress,
    }: {
      disabled?: boolean;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        onPress={disabled ? undefined : onPress}
      >
        <Text>Save</Text>
      </Pressable>
    ),
  };
});

// A native menu too: each action renders as a button named for its song.
jest.mock("@/components/ui/RowMenu", () => {
  const { Pressable, Text } = require("react-native");
  return {
    RowMenu: ({
      accessibilityLabel,
      actions,
    }: {
      accessibilityLabel: string;
      actions: {
        key: string;
        label: string;
        disabled?: boolean;
        onPress: () => void;
      }[];
    }) =>
      actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityLabel={`${action.label} (${accessibilityLabel})`}
          accessibilityState={{ disabled: !!action.disabled }}
          onPress={action.disabled ? undefined : action.onPress}
        >
          <Text>{action.label}</Text>
        </Pressable>
      )),
  };
});

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import PlaylistEditScreen from "@/app/(app)/(tabs)/(library)/playlist-edit";
import * as Haptics from "expo-haptics";
import { api } from "@/lib/api/client";
import { flowKeys } from "@/lib/query-keys";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";

const mockPut = api.put as jest.Mock;
const mockPost = api.post as jest.Mock;

const PLAYLIST: SharedPlaylist = {
  id: "pl-1",
  name: "Road Trip",
  ownerUserId: 7,
  sourceName: null,
  sourceFlowId: null,
  trackCount: 3,
  recordHistory: true,
  showTrackAvailability: false,
  importSource: null,
};

const job = (id: string, trackName: string): FlowJob => ({
  id,
  playlistType: "pl-1",
  artistName: "Kate Bush",
  trackName,
  albumName: "Hounds of Love",
  artistMbid: null,
  albumMbid: null,
  trackMbid: null,
  libraryOwned: true,
  status: "done",
});

const JOBS = [
  job("job-a", "Running Up That Hill"),
  job("job-b", "Cloudbusting"),
  job("job-c", "Hounds of Love"),
];

async function open(playlist: Partial<SharedPlaylist> = {}) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  client.setQueryData(flowKeys.status(), {
    flows: [],
    staticPlaylists: [{ ...PLAYLIST, ...playlist }],
  });
  client.setQueryData(flowKeys.jobs("pl-1"), JOBS);
  await render(
    <QueryClientProvider client={client}>
      <PlaylistEditScreen />
    </QueryClientProvider>,
  );
}

const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

async function save() {
  await fireEvent.press(screen.getByText("Save"));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 7, role: "user" };
  mockPut.mockResolvedValue({ data: { success: true, playlistId: "pl-1" } });
  mockPost.mockResolvedValue({ data: { queued: true } });
});

describe("Edit Playlist", () => {
  it("saves the name, the new order and the removed songs, each by its own route", async () => {
    await open();

    await fireEvent.changeText(screen.getByDisplayValue("Road Trip"), "Tour");
    await press("Move to Top (More for Hounds of Love)");
    await press("Remove (More for Cloudbusting)");
    await save();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockPut).toHaveBeenCalledWith("/playlists/static-playlists/pl-1", {
      name: "Tour",
    });
    expect(mockPut).toHaveBeenCalledWith(
      "/playlists/static-playlists/pl-1/track-order",
      { jobIds: ["job-c", "job-a"] },
    );
    expect(mockPost).toHaveBeenCalledWith(
      "/playlists/static-playlists/pl-1/track-removals",
      { jobIds: ["job-b"] },
    );
  });

  it("taps when a song is picked up, and ticks at each place it passes", async () => {
    await open();

    mockDrag.start();
    expect(Haptics.impactAsync).toHaveBeenCalledWith("heavy");
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    mockDrag.changeIndex();
    mockDrag.changeIndex();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
  });

  it("saves a song dragged to a new place", async () => {
    await open();

    await act(() => mockReorder({ from: 0, to: 2 }));
    await save();

    await waitFor(() =>
      expect(mockPut).toHaveBeenCalledWith(
        "/playlists/static-playlists/pl-1/track-order",
        { jobIds: ["job-b", "job-c", "job-a"] },
      ),
    );
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("moves a song to the position typed for it", async () => {
    await open();

    await press("Move to… (More for Hounds of Love)");
    expect(screen.getByText('"Hounds of Love" is number 3 of 3')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("New position"), "2");
    await fireEvent.press(screen.getByText("Move"));
    await save();

    await waitFor(() =>
      expect(mockPut).toHaveBeenCalledWith(
        "/playlists/static-playlists/pl-1/track-order",
        { jobIds: ["job-a", "job-c", "job-b"] },
      ),
    );
  });

  it("lets a collaborator change the songs but not the name", async () => {
    mockUser = { id: 9, role: "user" };
    await open();

    expect(screen.queryByDisplayValue("Road Trip")).toBeNull();
    await press("Remove (More for Cloudbusting)");
    await save();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockPost).toHaveBeenCalledWith(
      "/playlists/static-playlists/pl-1/track-removals",
      { jobIds: ["job-b"] },
    );
    expect(mockPut).not.toHaveBeenCalled();
  });

  it("offers no moves on an import that keeps syncing", async () => {
    await open({
      importSource: {
        provider: "spotify",
        externalId: "abc",
        syncEnabled: true,
        syncIntervalHours: 24,
        keepRemovedTracks: true,
      },
    });

    expect(screen.queryByText("Move to Top")).toBeNull();
    expect(screen.queryByLabelText("Drag Cloudbusting")).toBeNull();
    expect(
      screen.getByLabelText("Remove (More for Cloudbusting)"),
    ).toBeTruthy();
  });

  it("leaves with Cancel, dropping the edits", async () => {
    await open();
    await fireEvent.changeText(screen.getByDisplayValue("Road Trip"), "Tour");

    await fireEvent.press(screen.getByText("Cancel"));

    expect(mockBack).toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("goes back without a request when nothing changed", async () => {
    await open();

    await save();

    expect(mockBack).toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });
});
