jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  api: {
    defaults: { baseURL: "http://server/api" },
    get: jest.fn(),
    put: jest.fn(),
    post: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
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
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The list's drag runs on Reanimated, which Jest can't. The stand-in lists the
// rows and hands out the reorder its drag would report. Jest lays nothing out,
// so it also hands out the callback the list reports the rows on screen with.
let mockReorder: (event: { from: number; to: number }) => void;
let mockDrag: { start: () => void; changeIndex: () => void };
let mockRowsOnScreen: (info: { viewableItems: { key: string }[] }) => void;
jest.mock("react-native-reorderable-list", () => {
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: ({
      onReorder,
      onDragStart,
      onIndexChange,
      onViewableItemsChanged,
      ...props
    }: any) => {
      mockReorder = onReorder;
      mockDrag = { start: onDragStart, changeIndex: onIndexChange };
      mockRowsOnScreen = onViewableItemsChanged;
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

// A native menu: each action renders as a button named by its label.
jest.mock("@/components/flow/CoverMenu", () => {
  const { Pressable, Text } = require("react-native");
  return {
    CoverMenu: ({
      actions,
      disabled,
    }: {
      disabled?: boolean;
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
          accessibilityLabel={action.label}
          onPress={disabled || action.disabled ? undefined : action.onPress}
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
import PlaylistEditScreen from "@/app/(app)/(tabs)/(library,offline,playlists,search)/playlist-edit";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { api } from "@/lib/api/client";
import { flowKeys } from "@/lib/query-keys";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";

const mockGet = api.get as jest.Mock;
const mockPut = api.put as jest.Mock;
const mockPost = api.post as jest.Mock;
const mockDelete = api.delete as jest.Mock;

const PICK = { style: "artist", artistKey: "kate-bush", template: "t1" };
const SHUFFLED = { style: "artist", artistKey: "kate-bush", template: "t2" };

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
  createdAt: 0,
  updatedAt: 0,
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

const SYNCING = {
  provider: "spotify-playlist",
  externalId: "abc",
  syncEnabled: true,
  syncIntervalHours: 24,
  keepRemovedTracks: true,
};

const JOBS = [
  job("job-a", "Running Up That Hill"),
  job("job-b", "Cloudbusting"),
  job("job-c", "Hounds of Love"),
];

/** The screen as it first draws, before the list reports rows on screen. */
async function show(playlist: Partial<SharedPlaylist> = {}) {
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

async function open(playlist: Partial<SharedPlaylist> = {}) {
  await show(playlist);
  // Each row's menu mounts once the list has kept still with the row on
  // screen. All three fit.
  await act(() =>
    mockRowsOnScreen({ viewableItems: JOBS.map((job) => ({ key: job.id })) }),
  );
  await screen.findByLabelText(`Remove (More for ${JOBS.at(-1)!.trackName})`);
}

const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

async function save() {
  await fireEvent.press(screen.getByText("Save"));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 7, role: "user" };
  mockGet.mockResolvedValue({ data: { pick: null } });
  mockPut.mockResolvedValue({ data: { success: true, playlistId: "pl-1" } });
  mockPost.mockImplementation((path: string) =>
    Promise.resolve({
      data: path.endsWith("/shuffle") ? { pick: SHUFFLED } : { ok: true },
    }),
  );
  mockDelete.mockResolvedValue({ data: { ok: true } });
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

  it("readies a song's menu at once when its ⋯ is pressed before the list settles", async () => {
    await show();

    await press("More for Cloudbusting");
    expect(
      screen.getByLabelText("Remove (More for Cloudbusting)"),
    ).toBeTruthy();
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

  it("offers moves on an import once the owner sets Auto-sync to None, and saves it first", async () => {
    await open({ importSource: SYNCING });

    expect(screen.queryByText("Move to Top")).toBeNull();
    expect(screen.queryByLabelText("Drag Cloudbusting")).toBeNull();
    expect(
      screen.getByText(
        "Keeps the order from Spotify. Choose None to move songs.",
      ),
    ).toBeTruthy();

    await press("None");
    expect(screen.getByLabelText("Drag Cloudbusting")).toBeTruthy();
    await act(() => mockReorder({ from: 0, to: 2 }));
    await save();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    // A sync between the two would put Spotify's order back.
    expect(mockPut.mock.calls).toEqual([
      [
        "/playlists/static-playlists/pl-1",
        { importSource: { syncEnabled: false, syncIntervalHours: 0 } },
      ],
      [
        "/playlists/static-playlists/pl-1/track-order",
        { jobIds: ["job-b", "job-c", "job-a"] },
      ],
    ]);
  });

  it("saves a new Auto-sync interval on its own", async () => {
    await open({ importSource: SYNCING });

    await press("Every 6 Hours");
    await save();

    await waitFor(() =>
      expect(mockPut).toHaveBeenCalledWith("/playlists/static-playlists/pl-1", {
        importSource: { syncEnabled: true, syncIntervalHours: 6 },
      }),
    );
  });

  it("leaves Auto-sync to the owner", async () => {
    mockUser = { id: 9, role: "user" };
    await open({ importSource: SYNCING });

    expect(
      screen.getByText(
        "This playlist syncs from its source, which sets the order.",
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Auto-sync")).toBeNull();
  });

  describe("cover", () => {
    it("saves a shuffled cover", async () => {
      await open();

      await press("Shuffle Design");
      await waitFor(() =>
        expect(mockPost).toHaveBeenCalledWith(
          "/playlists/artwork/pl-1/shuffle",
          { style: "artist", previous: null },
        ),
      );
      await save();

      await waitFor(() =>
        expect(mockPost).toHaveBeenCalledWith(
          "/playlists/artwork/pl-1/generate",
          { style: "artist", pick: SHUFFLED },
        ),
      );
      expect(mockBack).toHaveBeenCalled();
    });

    it("draws a generated cover again for a new name, once the server has it", async () => {
      // The rename waits in the server's queue: the first read still has the
      // old name.
      const names = ["Road Trip", "Tour"];
      let statusReads = 0;
      mockGet.mockImplementation((path: string) =>
        Promise.resolve({
          data:
            path === "/playlists/status"
              ? {
                  flows: [],
                  staticPlaylists: [
                    { ...PLAYLIST, name: names[Math.min(statusReads++, 1)] },
                  ],
                }
              : { pick: PICK },
        }),
      );
      let readsBeforeCover = 0;
      mockPost.mockImplementation((path: string) => {
        if (path.endsWith("/generate")) readsBeforeCover = statusReads;
        return Promise.resolve({ data: { ok: true } });
      });
      await open();
      await waitFor(() =>
        expect(mockGet).toHaveBeenCalledWith("/playlists/artwork/pl-1/pick"),
      );

      await fireEvent.changeText(screen.getByDisplayValue("Road Trip"), "Tour");
      await save();

      await waitFor(
        () =>
          expect(mockPost).toHaveBeenCalledWith(
            "/playlists/artwork/pl-1/generate",
            { style: "artist", pick: PICK },
          ),
        { timeout: 3000 },
      );
      expect(readsBeforeCover).toBe(2);
    });

    it("switches the generated design to plain without picking a new one", async () => {
      mockGet.mockResolvedValue({ data: { pick: PICK } });
      await open();
      await waitFor(() =>
        expect(mockGet).toHaveBeenCalledWith("/playlists/artwork/pl-1/pick"),
      );

      await press("Use Plain Design");
      await save();

      await waitFor(() =>
        expect(mockPost).toHaveBeenCalledWith(
          "/playlists/artwork/pl-1/generate",
          { style: "simple", pick: { ...PICK, style: "simple" } },
        ),
      );
      expect(mockPost).not.toHaveBeenCalledWith(
        "/playlists/artwork/pl-1/shuffle",
        expect.anything(),
      );
    });

    it("uploads a picked photo's bytes as its type", async () => {
      (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
        canceled: false,
        assets: [
          { uri: "file:///photo.png", mimeType: "image/png", fileSize: 1024 },
        ],
      });
      await open();

      await press("Choose Photo…");
      await save();

      await waitFor(() =>
        expect(mockPut).toHaveBeenCalledWith(
          "/playlists/artwork/pl-1",
          expect.any(ArrayBuffer),
          { contentType: "image/png" },
        ),
      );
    });

    it("refuses a photo over the server's 8 MB", async () => {
      (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
        canceled: false,
        assets: [
          { uri: "file:///big.jpg", mimeType: "image/jpeg", fileSize: 9e6 },
        ],
      });
      await open();

      await press("Choose Photo…");
      await save();

      expect(mockPut).not.toHaveBeenCalled();
      expect(mockBack).toHaveBeenCalled();
    });

    it("removes the cover", async () => {
      await open();

      await press("Remove Cover");
      await save();

      await waitFor(() =>
        expect(mockDelete).toHaveBeenCalledWith("/playlists/artwork/pl-1"),
      );
    });

    it("is the owner's to change", async () => {
      mockUser = { id: 9, role: "user" };
      await open();

      expect(screen.queryByLabelText("Shuffle Design")).toBeNull();
      expect(mockGet).not.toHaveBeenCalled();
    });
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
