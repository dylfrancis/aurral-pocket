jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  api: { defaults: { baseURL: "http://server/api" }, get: jest.fn() },
}));

let mockUser: { role: string; permissions: { accessPlaylists: boolean } };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    serverUrl: "http://server",
    token: "token",
    user: mockUser,
  }),
}));

jest.mock("@/components/player/MiniPlayerHost", () => ({
  MiniPlayerHost: ({ children }: { children: React.ReactNode }) => children,
}));

// The home's album rails and search results load Reanimated and the sheet
// library, which renderRouter's mocks can't run. No test here reads them.
jest.mock("@/components/library/LibraryAlbumRail", () => ({
  LibraryAlbumRail: () => null,
}));
jest.mock("@/components/library/LibrarySearchResults", () => ({
  LibrarySearchResults: () => null,
  isLibrarySearchQuery: () => false,
}));

// The real hook keeps the picked sort in memory across tests.
jest.mock("@/hooks/library/use-library-view", () =>
  require("@/test-support/library-view"),
);

jest.mock("@/hooks/use-view-mode", () => require("@/test-support/view-mode"));

// When each playlist was last played on the phone. Stored and kept per
// account in lib/playlist-plays, whose own suite covers that.
let mockPlays: Record<string, number> = {};
jest.mock("@/lib/playlist-plays", () => ({
  ...jest.requireActual("@/lib/playlist-plays"),
  usePlaylistPlays: () => mockPlays,
}));

jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});

// expo-router's testing library installs a Reanimated mock too thin for the
// page, so its content has its own suite. This one proves the route resolves.
jest.mock("@/components/flow/PlaylistDetailScreen", () => {
  const { Text } = require("react-native");
  return { PlaylistDetailScreen: () => <Text>The playlist page</Text> };
});
jest.mock("@/components/flow/FlowDetailScreen", () => {
  const { Text } = require("react-native");
  return { FlowDetailScreen: () => <Text>The flow page</Text> };
});

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from "expo-router/testing-library";
import LibraryLayout from "@/app/(app)/(tabs)/(library)/_layout";
import LibraryHome from "@/app/(app)/(tabs)/(library)/index";
import LibraryPlaylistsScreen, {
  ErrorBoundary,
} from "@/app/(app)/(tabs)/(library)/playlists";
import PlaylistRoute, {
  ErrorBoundary as PlaylistErrorBoundary,
} from "@/app/(app)/(tabs)/(library,offline,playlists,search)/playlist/[id]";
import FlowRoute from "@/app/(app)/(tabs)/(flow,library,playlists,search)/flow/[id]";
import { api, setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  forgetSavedLibrary,
  savePlaylist,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { downloads } from "@/test-support/expo-file-system";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import { flowFixture, statsFixture } from "@/test-support/flow-status";
import {
  headerMenuItems,
  pressHeaderMenuItem,
} from "@/test-support/header-menu";

const mockGet = api.get as jest.Mock;

const STATUS_PATH = "/playlists/status";

const ROAD_TRIP = {
  id: "pl-1",
  name: "Road Trip",
  trackCount: 2,
  tracks: [],
  recordHistory: true,
  createdAt: 1,
  updatedAt: 20,
};

const CHILL = flowFixture({ name: "Chill" });

const statusResponse = {
  flows: [CHILL],
  staticPlaylists: [ROAD_TRIP],
  flowStats: {},
  staticPlaylistStats: {},
};

function serve(status: unknown = statusResponse) {
  mockGet.mockImplementation((path: string) =>
    Promise.resolve(path === STATUS_PATH ? status : []),
  );
}

const OtherRoute = () => null;

async function open(initialUrl: string) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  // Under the real groups, so the absolute paths the app pushes must resolve.
  const routes: Record<string, unknown> = {
    _layout: LibraryLayout,
    index: LibraryHome,
    playlists: { default: LibraryPlaylistsScreen, ErrorBoundary },
    "playlist/[id]": {
      default: PlaylistRoute,
      ErrorBoundary: PlaylistErrorBoundary,
    },
    "playlist-edit": OtherRoute,
    "flow/[id]": FlowRoute,
    "flow-edit": OtherRoute,
    // The layout's other screens, so it finds every route it names.
    artists: OtherRoute,
    albums: OtherRoute,
    songs: OtherRoute,
    genres: OtherRoute,
    "genre/[genre]": OtherRoute,
    favorites: OtherRoute,
    blocklist: OtherRoute,
    offline: OtherRoute,
    "artist/[mbid]": OtherRoute,
    "album/[ref]": OtherRoute,
    "artist/albums": OtherRoute,
    "artist/releases": OtherRoute,
    "release/[mbid]": OtherRoute,
  };
  await renderRouter(
    Object.fromEntries(
      Object.entries(routes).map(([name, route]) => [
        `(app)/(tabs)/(library)/${name}`,
        route,
      ]),
    ) as never,
    {
      initialUrl,
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { role: "user", permissions: { accessPlaylists: true } };
  serve();
});

describe("Library > Playlists", () => {
  it("opens from the Library home and lists static playlists, not flows left out of it", async () => {
    await open("/");

    await fireEvent.press(screen.getByText("Playlists"));

    await waitFor(() => expect(screen.getByText("Road Trip")).toBeTruthy());
    expect(screen).toHavePathname("/playlists");
    expect(screen.queryByText("Chill")).toBeNull();
  });

  describe("without accessPlaylists", () => {
    beforeEach(() => {
      mockUser = { role: "user", permissions: { accessPlaylists: false } };
    });

    it("leaves the row off the Library home", async () => {
      await open("/");

      expect(screen.getByText("Favorites")).toBeTruthy();
      expect(screen.queryByText("Playlists")).toBeNull();
    });

    it("refuses a deep link without requesting the playlists", async () => {
      await open("/playlists");

      expect(
        screen.getByText("You don't have access to Playlists"),
      ).toBeTruthy();
      expect(mockGet).not.toHaveBeenCalled();
    });
  });

  it("explains the empty list without offering to create a flow", async () => {
    serve({ ...statusResponse, staticPlaylists: [] });

    await open("/playlists");

    await waitFor(() =>
      expect(screen.getByText(/^No playlists yet/)).toBeTruthy(),
    );
    expect(screen.queryByText("Create Flow")).toBeNull();
  });

  it("lists a flow with Show in Library on, marked as a flow, and opens its page", async () => {
    serve({ ...statusResponse, flows: [{ ...CHILL, showInLibrary: true }] });
    await open("/playlists");
    await waitFor(() => expect(screen.getByText("Chill")).toBeTruthy());
    expect(screen.getByText("Flow")).toBeTruthy();
    expect(screen.getByText("30 tracks · Your recommendations")).toBeTruthy();

    await fireEvent.press(screen.getByText("Chill"));

    await waitFor(() => expect(screen.getByText("The flow page")).toBeTruthy());
    expect(screen).toHavePathname("/flow/flow-1");
  });

  it("opens a playlist's page", async () => {
    await open("/playlists");
    await waitFor(() => expect(screen.getByText("Road Trip")).toBeTruthy());

    await fireEvent.press(screen.getByText("Road Trip"));

    await waitFor(() =>
      expect(screen.getByText("The playlist page")).toBeTruthy(),
    );
    expect(screen).toHavePathname("/playlist/pl-1");
  });

  // As with a VPN up in airplane mode, which the phone counts as a connection.
  describe("while the phone is connected but the server isn't answering", () => {
    const GYM = { ...ROAD_TRIP, id: "pl-2", name: "Gym" };
    const isOn = (title: string) =>
      headerMenuItems().find((item) => item.title === title)?.isOn;
    const wait = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    /** The status read stays open until the test answers or fails it. */
    function holdStatus() {
      const held = {} as {
        answer: (status: unknown) => void;
        fail: (error: Error) => void;
      };
      const status = new Promise((resolve, reject) => {
        held.answer = resolve;
        held.fail = reject;
      });
      mockGet.mockImplementation((path: string) =>
        path === STATUS_PATH ? status : Promise.resolve([]),
      );
      return held;
    }

    async function saveRoadTrip() {
      savePlaylist({
        playlist: ROAD_TRIP as unknown as SharedPlaylist,
        jobs: [{ id: "job-1", status: "done" } as FlowJob],
      });
      await wait(0);
      downloads.shift()!.finish(1_000);
      await wait(0);
    }

    beforeEach(async () => {
      jest.useFakeTimers();
      setBaseUrl("http://server");
      setAuthToken("token");
      setSavedLibraryUser(1);
      await wait(0);
    });

    afterEach(async () => {
      await forgetSavedLibrary();
      setSavedLibraryUser(null);
      setAuthToken(null);
      setBaseUrl("");
    });

    it("lists the saved playlists after a short wait, then all of them once it answers", async () => {
      await saveRoadTrip();
      const status = holdStatus();
      await open("/playlists");

      // Not at once, or the list would shift under a tap as the rest arrive.
      await wait(1_000);
      expect(screen.queryByText("Road Trip")).toBeNull();

      await wait(3_000);
      expect(screen.getByText("Road Trip")).toBeTruthy();
      expect(isOn("Saved Offline")).toBe(true);

      await act(async () =>
        status.answer({
          ...statusResponse,
          staticPlaylists: [ROAD_TRIP, GYM],
        }),
      );
      await wait(0);
      expect(screen.getByText("Gym")).toBeTruthy();
      expect(isOn("All Playlists")).toBe(true);
    });

    it("lists the saved playlists at once with Saved Offline picked", async () => {
      await saveRoadTrip();
      holdStatus();
      await open("/playlists");

      await pressHeaderMenuItem("Saved Offline");

      expect(screen.getByText("Road Trip")).toBeTruthy();
    });

    it("keeps listing the saved playlists when the read fails", async () => {
      await saveRoadTrip();
      const status = holdStatus();
      await open("/playlists");

      await act(async () => status.fail(new Error("Network Error")));
      await wait(3_000);

      expect(screen.getByText("Road Trip")).toBeTruthy();
      expect(screen.queryByText("Failed to load playlists")).toBeNull();
    });

    it("offers Try Again when the read fails with nothing saved", async () => {
      const status = holdStatus();
      await open("/playlists");

      await act(async () => status.fail(new Error("Network Error")));
      await wait(0);
      expect(screen.getByText("Failed to load playlists")).toBeTruthy();

      serve();
      await fireEvent.press(screen.getByText("Try Again"));
      await wait(0);
      expect(screen.getByText("Road Trip")).toBeTruthy();
    });
  });

  describe("as a grid", () => {
    const isOn = (title: string) =>
      headerMenuItems().find((item) => item.title === title)?.isOn;

    it("opens as a list, and switches between rows and cards", async () => {
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Road Trip")).toBeTruthy());
      expect(isOn("List")).toBe(true);
      expect(screen.getByText("0/2 ready")).toBeTruthy();

      await pressHeaderMenuItem("Grid");

      expect(isOn("Grid")).toBe(true);
      expect(screen.getByText("Road Trip")).toBeTruthy();
      expect(screen.getByText("2 tracks")).toBeTruthy();
      expect(screen.queryByText("0/2 ready")).toBeNull();

      await pressHeaderMenuItem("List");

      expect(screen.getByText("0/2 ready")).toBeTruthy();
    });

    it("opens a playlist's page from its card", async () => {
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Road Trip")).toBeTruthy());
      await pressHeaderMenuItem("Grid");

      await fireEvent.press(screen.getByText("Road Trip"));

      await waitFor(() => expect(screen).toHavePathname("/playlist/pl-1"));
    });

    it("marks a flow's card, counts its tracks, and opens its page", async () => {
      serve({
        ...statusResponse,
        flows: [{ ...CHILL, showInLibrary: true }],
        flowStats: { [CHILL.id]: statsFixture({ total: 28 }) },
      });
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Chill")).toBeTruthy());
      await pressHeaderMenuItem("Grid");

      // One mark, so the playlist beside it has none.
      expect(screen.getByLabelText("Flow")).toBeTruthy();
      expect(screen.getByText("28 tracks")).toBeTruthy();

      await fireEvent.press(screen.getByText("Chill"));

      await waitFor(() => expect(screen).toHavePathname("/flow/flow-1"));
    });

    it("says Off for a flow that's off", async () => {
      serve({
        ...statusResponse,
        flows: [{ ...CHILL, showInLibrary: true, enabled: false }],
      });
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Chill")).toBeTruthy());

      await pressHeaderMenuItem("Grid");

      expect(screen.getByText("Off")).toBeTruthy();
      expect(screen.queryByText("30 tracks")).toBeNull();
    });
  });

  describe("sorting", () => {
    // Made in this order and edited in another, so each sort gives its own
    // order. "chill" checks that names sort regardless of case.
    const PLAYLISTS = [
      ROAD_TRIP,
      { ...ROAD_TRIP, id: "pl-2", name: "chill", createdAt: 2, updatedAt: 30 },
      {
        ...ROAD_TRIP,
        id: "pl-3",
        name: "Morning",
        createdAt: 3,
        updatedAt: 10,
      },
    ];

    const listedNames = () =>
      screen
        .getAllByText(/^(Road Trip|chill|Morning)$/)
        .map((row) => row.props.children);

    beforeEach(() => {
      mockPlays = {};
      serve({ ...statusResponse, staticPlaylists: PLAYLISTS });
    });

    it("lists the newest playlist first until a sort is picked", async () => {
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Morning")).toBeTruthy());

      expect(listedNames()).toEqual(["Morning", "chill", "Road Trip"]);
      expect(
        headerMenuItems().find((item) => item.title === "Newest First")?.isOn,
      ).toBe(true);
    });

    it.each([
      ["Recently Edited", ["chill", "Road Trip", "Morning"]],
      ["Oldest First", ["Road Trip", "chill", "Morning"]],
      ["Name A-Z", ["chill", "Morning", "Road Trip"]],
      ["Name Z-A", ["Road Trip", "Morning", "chill"]],
    ])("orders the list by %s", async (sort, names) => {
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Morning")).toBeTruthy());

      await pressHeaderMenuItem(sort);

      expect(listedNames()).toEqual(names);
    });

    // A flow's tracks are as new as its last refresh.
    it("sorts a listed flow by when it last refreshed", async () => {
      serve({
        ...statusResponse,
        staticPlaylists: PLAYLISTS,
        flows: [
          {
            ...CHILL,
            name: "Weekly",
            showInLibrary: true,
            createdAt: 0,
            lastRunAt: 2.5,
          },
        ],
      });
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Weekly")).toBeTruthy());

      expect(
        screen
          .getAllByText(/^(Road Trip|chill|Morning|Weekly)$/)
          .map((row) => row.props.children),
      ).toEqual(["Morning", "Weekly", "chill", "Road Trip"]);
    });

    it("lists the playlists played last first, then the rest newest first", async () => {
      // Road Trip is the oldest and was played last; chill was never played.
      mockPlays = { "pl-3": 100, "pl-1": 200 };
      await open("/playlists");
      await waitFor(() => expect(screen.getByText("Morning")).toBeTruthy());

      await pressHeaderMenuItem("Recently Played");

      expect(listedNames()).toEqual(["Road Trip", "Morning", "chill"]);
    });
  });
});
