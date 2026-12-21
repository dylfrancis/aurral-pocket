jest.mock("burnt", () => ({ toast: jest.fn() }));

let mockUser: {
  role: string;
  permissions: Partial<Record<Permission, boolean>>;
};
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    serverUrl: "http://server",
    token: "token",
    user: mockUser,
  }),
}));

jest.mock("@/lib/api/flow", () => ({
  ...jest.requireActual("@/lib/api/flow"),
  convertFlowToStaticPlaylist: jest.fn(() =>
    Promise.resolve({ id: "pl-9", name: "Saved" }),
  ),
  deleteFlow: jest.fn(() => Promise.resolve()),
  downloadSavedFlowTracks: jest.fn(() => Promise.resolve()),
  getFlowStatus: jest.fn(),
  getPlaylistJobs: jest.fn(),
  researchFlowTrack: jest.fn(() => Promise.resolve()),
  retryTrackJob: jest.fn((jobId: string) =>
    Promise.resolve({ jobId, status: "pending" }),
  ),
  setFlowEnabled: jest.fn(() => Promise.resolve()),
  startFlow: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/lib/playlist-plays", () => ({
  ...jest.requireActual("@/lib/playlist-plays"),
  recordPlaylistPlay: jest.fn(() => Promise.resolve()),
}));

jest.mock("expo-localization", () => ({
  getCalendars: () => [{ uses24hourClock: false }],
}));

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  requestTrackDownload: jest.fn(),
}));

jest.mock("@/lib/player/player", () => ({
  pause: jest.fn(),
  pauseClip: jest.fn(),
  playItem: jest.fn(),
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
  resume: jest.fn(),
  useCurrentTrack: () => null,
  usePlaybackState: () => "stopped",
  usePlayerStatus: () => ({}),
}));

jest.mock("@/components/library/PlayingBars", () => ({
  PlayingBars: () => null,
}));

jest.mock("@/components/flow/AddToPlaylistSheet", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    useAddToPlaylist: () => {
      const [track, setTrack] = React.useState(null);
      return {
        canAddToPlaylist: true,
        selection: track ? { tracks: [track] } : null,
        open: setTrack,
        close: () => setTrack(null),
      };
    },
    AddToPlaylistSheet: ({
      selection,
    }: {
      selection: {
        tracks: { trackName: string; reason?: string | null }[];
      } | null;
    }) =>
      selection ? (
        <>
          <Text>Adding {selection.tracks[0].trackName}</Text>
          {selection.tracks[0].reason ? (
            <Text>Picked {selection.tracks[0].reason}</Text>
          ) : null}
        </>
      ) : null,
  };
});

jest.mock("expo-image", () => ({ Image: () => null }));

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  // The native menu renders nothing under Jest, so each action renders as a
  // pressable labelled by its title.
  const { isMenuActionOn } = require("@/test-support/menu-action");
  const MenuAction = ({ children, disabled, isOn, icon, onPress }: any) =>
    React.createElement(
      Pressable,
      {
        accessibilityLabel: children,
        accessibilityState: { checked: isMenuActionOn({ isOn, icon }) },
        disabled,
        onPress,
      },
      React.createElement(Text, null, children),
    );
  const Passthrough = ({ children }: any) =>
    React.createElement(React.Fragment, null, children);
  const Toolbar = Object.assign(Passthrough, {
    Button: MenuAction,
    Menu: Passthrough,
    MenuAction,
  });
  return {
    useFocusEffect: jest.fn(),
    useLocalSearchParams: () => ({ id: "flow-1" }),
    useNavigation: () => ({ setOptions: jest.fn() }),
    useRouter: () => ({ back: mockBack, push: mockPush }),
    Stack: { Screen: () => null, SearchBar: () => null, Toolbar },
  };
});

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
  useIsFocused: () => true,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// CollectionPage's footer, which a flow doesn't use, imports it.
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: jest.fn(),
  scheduleOnUI: jest.fn(),
}));

jest.mock("react-native-reanimated", () => {
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: { FlatList },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedScrollHandler: () => () => {},
  };
});

jest.mock("@/components/detail/ScrollHeaderTitle", () => ({
  ScrollHeaderTitle: () => null,
}));

import React from "react";
import { Alert } from "react-native";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { FlowDetailScreen } from "@/components/flow/FlowDetailScreen";
import { ApiError, setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  convertFlowToStaticPlaylist,
  deleteFlow,
  downloadSavedFlowTracks,
  getFlowStatus,
  getPlaylistJobs,
  researchFlowTrack,
  retryTrackJob,
  setFlowEnabled,
  startFlow,
} from "@/lib/api/flow";
import { requestTrackDownload } from "@/lib/api/library";
import { playQueueFrom } from "@/lib/player/player";
import { recordPlaylistPlay } from "@/lib/playlist-plays";
import type { Permission } from "@/lib/types/auth";
import type {
  Flow,
  FlowStatusSnapshot,
  FlowJob,
  PlaylistStats,
} from "@/lib/types/flow";
import {
  flowFixture,
  flowStatusFixture,
  statsFixture,
} from "@/test-support/flow-status";

const mockPlayQueueFrom = playQueueFrom as jest.Mock;
const mockRequestTrackDownload = requestTrackDownload as jest.Mock;

function job(id: string, overrides: Partial<FlowJob> = {}): FlowJob {
  return {
    id,
    playlistType: "flow-1",
    artistName: `Artist ${id}`,
    trackName: `Track ${id}`,
    albumName: `Album ${id}`,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    status: "done",
    libraryOwned: false,
    ...overrides,
  };
}

const FLOW = flowFixture({ size: 3 });

function serve({
  flow = FLOW,
  jobs = [job("a"), job("b", { status: "downloading" })],
  stats = statsFixture({ done: 1, total: 3 }),
  staticPlaylists = [] as { name: string }[],
  status = {} as Partial<FlowStatusSnapshot>,
}: {
  flow?: Flow;
  jobs?: FlowJob[];
  stats?: PlaylistStats;
  staticPlaylists?: { name: string }[];
  status?: Partial<FlowStatusSnapshot>;
} = {}) {
  (getFlowStatus as jest.Mock).mockResolvedValue(
    flowStatusFixture({
      flows: [flow],
      staticPlaylists: staticPlaylists as FlowStatusSnapshot["staticPlaylists"],
      flowStats: { "flow-1": stats },
      ...status,
    }),
  );
  (getPlaylistJobs as jest.Mock).mockResolvedValue(jobs);
}

const clients: QueryClient[] = [];

async function renderPage() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(client);
  await render(
    <QueryClientProvider client={client}>
      <React.Suspense fallback={null}>
        <FlowDetailScreen />
      </React.Suspense>
    </QueryClientProvider>,
  );
}

async function open() {
  await renderPage();
  await screen.findByText("Track a");
}

function openTrackSheet(trackName: string) {
  return fireEvent.press(
    screen.getByLabelText(`More actions for ${trackName}`),
  );
}

async function pressTrackMenu(trackName: string, action: string) {
  await openTrackSheet(trackName);
  return fireEvent.press(screen.getByRole("button", { name: action }));
}

/** Opens a track's sheet and finds one of its actions, if it has it. */
async function sheetAction(trackName: string, action: string) {
  await openTrackSheet(trackName);
  return screen.queryByRole("button", { name: action });
}

function confirmAlert(buttonText: string) {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] ?? [];
  const button = buttons.find(
    (entry: { text: string }) => entry.text === buttonText,
  );
  return act(async () => button.onPress());
}

beforeEach(() => {
  jest.clearAllMocks();
  setBaseUrl("http://server");
  setAuthToken("token");
  mockUser = {
    role: "user",
    permissions: { accessFlows: true, accessPlaylists: true, addAlbum: true },
  };
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  serve();
});

afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

describe("FlowDetailScreen", () => {
  it("refuses a deep link without accessFlows, requesting nothing", async () => {
    mockUser = {
      role: "user",
      permissions: { accessFlows: false, accessPlaylists: true },
    };

    await renderPage();

    expect(screen.getByText("You don't have access to Flows")).toBeTruthy();
    expect(getFlowStatus).not.toHaveBeenCalled();
    expect(getPlaylistJobs).not.toHaveBeenCalled();
  });

  it("says so when the flow no longer exists", async () => {
    (getFlowStatus as jest.Mock).mockResolvedValue(flowStatusFixture());

    await renderPage();

    expect(await screen.findByText("This flow no longer exists")).toBeTruthy();
  });

  it("says what the flow plays, how many tracks it has, and when it refreshes", async () => {
    serve({
      jobs: [
        job("a", { durationMs: 40 * 60_000 }),
        job("b", { durationMs: 30 * 60_000 }),
        job("c", { status: "failed" }),
      ],
    });

    await open();

    expect(screen.getByText("Your recommendations")).toBeTruthy();
    expect(
      screen.getByText("2/3 tracks, 1 hr 10 min · Mondays at 6 AM"),
    ).toBeTruthy();
  });

  describe("what it's doing", () => {
    it.each([
      [
        "picking tracks while Aurral runs this flow",
        {
          operationQueue: {
            processing: true,
            currentLabel: "manual-start:flow-1",
          },
        },
        undefined,
        "Picking new tracks…",
      ],
      [
        "how far its downloads are",
        {},
        statsFixture({ total: 3, done: 1, downloading: 1, pending: 1 }),
        "Downloading 1 of 3",
      ],
    ])("says it's %s", async (_case, status, stats, message) => {
      serve({ status, ...(stats && { stats }) });

      await open();

      expect(screen.getByText(message)).toBeTruthy();
    });

    // The worker's hint is server-wide, and can be about another flow.
    it("stays quiet while Aurral works on another flow", async () => {
      serve({
        status: {
          operationQueue: {
            processing: true,
            currentLabel: "scheduled:flow-2",
          },
          hint: { phase: "preparing", message: "Building Workout" },
        },
      });

      await open();

      expect(screen.queryByText(/Workout/)).toBeNull();
      expect(screen.queryByText("Picking new tracks…")).toBeNull();
    });
  });

  // Aurral working on another flow doesn't make this one look busy.
  it("says why a refresh left it empty, and opens the editor from there", async () => {
    serve({
      flow: { ...FLOW, lastRunAt: Date.now() },
      jobs: [],
      stats: statsFixture(),
      status: {
        operationQueue: { processing: true, currentLabel: "scheduled:flow-2" },
      },
    });
    await renderPage();

    await fireEvent.press(await screen.findByText("Edit Flow"));

    expect(
      screen.getByText(
        "This refresh found no tracks. Try fewer tags, a wider year range, or another source.",
      ),
    ).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/flow-edit",
      params: { id: "flow-1" },
    });
  });

  it("says why when a track's reason differs from the others", async () => {
    serve({
      jobs: [
        job("a", { reason: "Similar to Four Tet" }),
        job("b", { reason: "Trending this week" }),
      ],
    });

    await open();

    expect(screen.getByText("Artist a · Similar to Four Tet")).toBeTruthy();
    expect(screen.getByText("Artist b · Trending this week")).toBeTruthy();
  });

  it("names the album when every track has the same reason", async () => {
    serve({
      jobs: [
        job("a", { reason: "Trending this week" }),
        job("b", { reason: "Trending this week" }),
      ],
    });

    await open();

    expect(screen.getByText("Artist a · Album a")).toBeTruthy();
  });

  it("lists failed and cancelled tracks, and retries one from its menu", async () => {
    serve({
      jobs: [
        job("a"),
        job("b", { status: "failed" }),
        job("c", { status: "cancelled" }),
      ],
    });
    await open();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Cancelled")).toBeTruthy();
    serve({
      jobs: [
        job("a"),
        job("b", { status: "pending" }),
        job("c", { status: "cancelled" }),
      ],
    });

    await pressTrackMenu("Track b", "Retry Download");

    expect(retryTrackJob).toHaveBeenCalledWith("b");
    expect(await screen.findByText("Queued")).toBeTruthy();
  });

  it("offers no download or retry without permission to download, but still stops one", async () => {
    mockUser = {
      role: "user",
      permissions: { accessFlows: true, accessPlaylists: true },
    };
    serve({
      jobs: [
        job("a"),
        job("b", { status: "failed" }),
        job("s", { status: "saved" }),
        job("d", { status: "downloading" }),
      ],
    });
    await open();

    expect(screen.queryByText(/^Download \d/)).toBeNull();
    // Retry was all the failed track had.
    expect(screen.queryByLabelText("More actions for Track b")).toBeNull();
    expect(await sheetAction("Track s", "Download")).toBeNull();
    expect(await sheetAction("Track d", "Restart Download")).toBeNull();
    expect(screen.getByRole("button", { name: "Stop Download" })).toBeTruthy();
  });

  describe("saved picks", () => {
    beforeEach(() => {
      serve({ jobs: [job("a"), job("s", { status: "saved" })] });
    });

    it("previews one alongside the downloaded tracks, without counting a play", async () => {
      await open();
      expect(screen.getByText("Not downloaded")).toBeTruthy();

      await fireEvent.press(screen.getByText("Track s"));

      const [items, startId] = mockPlayQueueFrom.mock.calls[0];
      expect(items.map((item: { id: string }) => item.id)).toEqual(["a", "s"]);
      expect(startId).toBe("s");
      expect(items[0].recordHistory).not.toBe(false);
      expect(items[1].recordHistory).toBe(false);
    });

    it.each([
      ["skips them once a pick is downloaded", [job("a")], ["a"]],
      ["plays them while nothing is downloaded", [], ["s", "t"]],
    ])("%s", async (_, downloaded, queued) => {
      serve({
        jobs: [
          job("s", { status: "saved" }),
          ...downloaded,
          job("t", { status: "saved" }),
        ],
      });
      await renderPage();

      await fireEvent.press(await screen.findByText("Play"));

      const [items, startId] = mockPlayQueueFrom.mock.calls[0];
      expect(items.map((item: { id: string }) => item.id)).toEqual(queued);
      expect(startId).toBe(queued[0]);
    });

    it("downloads one from its menu", async () => {
      await open();

      await pressTrackMenu("Track s", "Download");

      expect(researchFlowTrack).toHaveBeenCalledWith("flow-1", "s");
      expect(await screen.findByText("Queued")).toBeTruthy();
    });
  });

  it("turns on a flow that's off, in Play's place", async () => {
    serve({
      flow: { ...FLOW, enabled: false },
      jobs: [],
      stats: statsFixture(),
    });
    await renderPage();
    expect(
      await screen.findByText("Off. Turn it on to build a new mix."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Play Chill")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Turn on Chill"));

    expect(setFlowEnabled).toHaveBeenCalledWith("flow-1", true);
  });

  // A run that fails leaves the last refresh where it was.
  it("stops building once a Turn On's run has ended, even without a refresh", async () => {
    const lastRunAt = Date.now() - 86_400_000;
    serve({
      flow: { ...FLOW, enabled: false, lastRunAt },
      jobs: [],
      stats: statsFixture(),
    });
    await renderPage();
    const turnOn = await screen.findByLabelText("Turn on Chill");
    // On now, with its run still waiting in Aurral's queue.
    serve({
      flow: { ...FLOW, lastRunAt },
      jobs: [],
      stats: statsFixture(),
      status: { operationQueue: { processing: true, currentLabel: null } },
    });
    await fireEvent.press(turnOn);
    expect(await screen.findByText("Building a new mix…")).toBeTruthy();

    serve({
      flow: { ...FLOW, lastRunAt },
      jobs: [],
      stats: statsFixture(),
      status: {
        operationQueue: { processing: true, currentLabel: "enable:flow-1" },
      },
    });
    await act(() => clients[0].invalidateQueries());
    // Running: Refresh Now waits for it.
    await waitFor(() =>
      expect(screen.getByLabelText("Refresh Now")).toBeDisabled(),
    );

    serve({ flow: { ...FLOW, lastRunAt }, jobs: [], stats: statsFixture() });
    await act(() => clients[0].invalidateQueries());

    expect(
      await screen.findByText(/^This refresh found no tracks/),
    ).toBeTruthy();
  });

  describe("playing", () => {
    it("queues the ready tracks under the flow's name", async () => {
      await open();

      await fireEvent.press(screen.getByText("Play"));

      const [items, startId, context] = mockPlayQueueFrom.mock.calls[0];
      expect(items.map((item: { id: string }) => item.id)).toEqual(["a"]);
      expect(startId).toBe("a");
      expect(context).toMatchObject({ albumTitle: "Chill" });
    });

    // For Recently Played, when the flow is listed in Playlists.
    it("records the flow as played once it starts, and not when it can't", async () => {
      await open();
      mockPlayQueueFrom.mockResolvedValueOnce(false);
      await fireEvent.press(screen.getByText("Play"));
      expect(recordPlaylistPlay).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByText("Play"));

      await waitFor(() =>
        expect(recordPlaylistPlay).toHaveBeenCalledWith(
          "flow-1",
          expect.any(String),
        ),
      );
    });

    it("keeps a flow's plays out of history when it opted out", async () => {
      serve({ flow: { ...FLOW, recordHistory: false } });
      await open();

      await fireEvent.press(screen.getByText("Track a"));

      expect(mockPlayQueueFrom.mock.calls[0][0][0].recordHistory).toBe(false);
    });
  });

  it("saves a ready track to a playlist from its menu, with why the flow picked it", async () => {
    serve({ jobs: [job("a", { reason: "because you like Artist z" })] });
    await open();

    await pressTrackMenu("Track a", "Add to Playlist");

    expect(screen.getByText("Adding Track a")).toBeTruthy();
    expect(screen.getByText("Picked because you like Artist z")).toBeTruthy();
  });

  describe("Add to Library", () => {
    beforeEach(() => {
      mockUser = {
        role: "user",
        permissions: {
          accessFlows: true,
          accessPlaylists: true,
          addAlbum: true,
        },
      };
    });

    it("sends a finished track with the flow's pick, and stops offering it once the file moves", async () => {
      // Still unowned on the server: its scan of the moved file takes a
      // moment longer.
      serve({
        jobs: [
          job("a", {
            trackMbid: "rec-a",
            releaseMbid: "rel-a",
            trackNumber: 3,
            durationMs: 201_000,
          }),
        ],
      });
      mockRequestTrackDownload.mockResolvedValue({
        success: true,
        queued: false,
        reused: true,
      });
      await open();

      await pressTrackMenu("Track a", "Add to Library");

      expect(mockRequestTrackDownload).toHaveBeenCalledWith(
        expect.objectContaining({
          artistName: "Artist a",
          trackName: "Track a",
          albumName: "Album a",
          trackMbid: "rec-a",
          releaseMbid: "rel-a",
          trackNumber: 3,
          durationMs: 201_000,
        }),
      );
      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith(
          expect.objectContaining({ title: "Added Track a to your Library" }),
        ),
      );
      expect(await sheetAction("Track a", "Add to Library")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Add to Playlist" }),
      ).toBeTruthy();
    });

    it("shows a pick that was only queued as downloading", async () => {
      serve({ jobs: [job("a"), job("s", { status: "saved" })] });
      mockRequestTrackDownload.mockResolvedValue({
        success: true,
        queued: true,
      });
      await open();

      await pressTrackMenu("Track s", "Add to Library");

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith(
          expect.objectContaining({ title: "Adding Track s to your Library" }),
        ),
      );
      expect(await sheetAction("Track s", "Downloading…")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
    });

    it("isn't offered for a song the Library has, or while the flow downloads it", async () => {
      serve({
        jobs: [
          job("a", { libraryOwned: true }),
          job("b", { status: "downloading" }),
          job("c", { status: "failed" }),
        ],
      });
      await open();

      expect(await sheetAction("Track a", "Add to Library")).toBeNull();
      expect(await sheetAction("Track b", "Add to Library")).toBeNull();
      expect(await sheetAction("Track c", "Add to Library")).toBeTruthy();
    });

    it("isn't offered without permission to add albums", async () => {
      mockUser = {
        role: "user",
        permissions: { accessFlows: true, accessPlaylists: true },
      };
      await open();

      expect(await sheetAction("Track a", "Add to Library")).toBeNull();
    });
  });

  it("offers no menu on a track waiting for review", async () => {
    serve({ jobs: [job("a"), job("b", { status: "blocked" })] });

    await open();

    expect(screen.queryByLabelText("More actions for Track b")).toBeNull();
  });

  it("opens the artist of a track still waiting for review, from its pick", async () => {
    serve({
      jobs: [job("a"), job("b", { status: "blocked", artistMbid: "mb-b" })],
    });
    await open();

    await pressTrackMenu("Track b", "Go to Artist");

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/artist/[mbid]",
      params: { mbid: "mb-b", name: "Artist b" },
    });
  });

  it("opens the editor for this flow", async () => {
    await open();

    await fireEvent.press(screen.getByLabelText("Edit Chill"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/flow-edit",
      params: { id: "flow-1" },
    });
  });

  describe("the toolbar menu", () => {
    // Aurral answers once the run is queued, and plans the mix before its
    // status shows the run, so the page says so from the tap.
    it("refreshes from the top bar, saying so until the run is over", async () => {
      await open();
      // Queued behind another flow's run.
      serve({
        status: {
          operationQueue: {
            processing: true,
            currentLabel: "scheduled:flow-2",
          },
        },
      });

      await fireEvent.press(screen.getByLabelText("Refresh Now"));

      await waitFor(() => expect(startFlow).toHaveBeenCalledWith("flow-1", 3));
      await act(() => clients[0].invalidateQueries());
      expect(screen.getByText("Picking new tracks…")).toBeTruthy();
      expect(screen.getByLabelText("Refresh Now")).toBeDisabled();

      serve({ flow: { ...FLOW, lastRunAt: Date.now() } });
      await act(() => clients[0].invalidateQueries());

      await waitFor(() =>
        expect(screen.queryByText("Picking new tracks…")).toBeNull(),
      );
      expect(screen.getByLabelText("Refresh Now")).toBeEnabled();
    });

    it("can't refresh while Aurral is already running it", async () => {
      serve({
        status: {
          operationQueue: {
            processing: true,
            currentLabel: "scheduled:flow-1",
          },
        },
      });
      await open();

      expect(screen.getByLabelText("Refresh Now")).toBeDisabled();
    });

    it("turns off only once confirmed", async () => {
      await open();

      await fireEvent.press(screen.getByText("Turn Off"));
      expect(setFlowEnabled).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        "Turn Off “Chill”?",
        "Removes its 2 tracks and stops refreshes. Turning it back on builds a new mix.",
        expect.any(Array),
      );
      await confirmAlert("Turn Off");

      expect(setFlowEnabled).toHaveBeenCalledWith("flow-1", false);
    });

    it.each([
      ["no playlist has the name", [], "Chill Static"],
      ["the name is taken, in any case", ["chill static"], "Chill Static 2"],
      [
        "the numbered name is taken too",
        ["Chill Static", "Chill Static 2"],
        "Chill Static 3",
      ],
    ])("converts under a free name when %s", async (_case, taken, expected) => {
      serve({ staticPlaylists: taken.map((name) => ({ name })) });
      await open();

      await fireEvent.press(screen.getByText("Save as Playlist"));
      await confirmAlert("Save");

      await waitFor(() =>
        expect(convertFlowToStaticPlaylist).toHaveBeenCalledWith(
          "flow-1",
          expected,
        ),
      );
    });

    describe("downloading saved picks", () => {
      it("is offered only while some picks aren't downloaded", async () => {
        await open();

        expect(screen.queryByText(/^Download \d/)).toBeNull();
      });

      it("queues every saved pick", async () => {
        serve({
          jobs: [
            job("a"),
            job("s", { status: "saved" }),
            job("t", { status: "saved" }),
          ],
        });
        await open();

        await fireEvent.press(screen.getByText("Download 2 Tracks"));

        expect(downloadSavedFlowTracks).toHaveBeenCalledWith("flow-1");
        expect(await screen.findAllByText("Queued")).toHaveLength(2);
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Downloading 2 tracks",
          preset: "done",
        });
      });

      it("shows the server's reason when there is no download source", async () => {
        const reason =
          "No download source is configured. Configure yt-dlp in Settings → Downloads to enable downloads for flows and playlists.";
        (downloadSavedFlowTracks as jest.Mock).mockRejectedValueOnce(
          new ApiError(409, reason, { error: reason, message: reason }),
        );
        serve({ jobs: [job("a"), job("s", { status: "saved" })] });
        await open();

        await fireEvent.press(screen.getByText("Download 1 Track"));

        await waitFor(() =>
          expect(Alert.alert).toHaveBeenCalledWith(
            "Couldn't Download Tracks",
            reason,
          ),
        );
        expect(screen.getByText("Not downloaded")).toBeTruthy();
      });
    });

    it("can't convert without access to playlists", async () => {
      mockUser = { role: "user", permissions: { accessFlows: true } };
      await open();

      expect(screen.queryByText("Save as Playlist")).toBeNull();
    });

    it("can't convert a flow with nothing downloaded", async () => {
      serve({
        jobs: [job("a", { status: "pending" })],
        stats: statsFixture({ total: 1, pending: 1 }),
      });
      await open();

      await fireEvent.press(screen.getByText("Save as Playlist"));

      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it("leaves the page, then deletes, once confirmed", async () => {
      await open();

      await fireEvent.press(screen.getByText("Delete Flow"));
      expect(deleteFlow).not.toHaveBeenCalled();
      expect(mockBack).not.toHaveBeenCalled();
      await confirmAlert("Delete");

      expect(mockBack).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(deleteFlow).toHaveBeenCalled());
      expect((deleteFlow as jest.Mock).mock.calls[0][0]).toBe("flow-1");
    });

    it("says why when a delete fails", async () => {
      (deleteFlow as jest.Mock).mockRejectedValueOnce(
        new Error("Flow not found"),
      );
      await open();

      await fireEvent.press(screen.getByText("Delete Flow"));
      await confirmAlert("Delete");

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Couldn't delete flow",
          message: "Flow not found",
          preset: "error",
        }),
      );
    });
  });
});
