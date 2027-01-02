jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock("@/lib/api/flow", () => ({
  getFlowStatus: jest.fn(),
  createFlow: jest.fn(),
  updateFlow: jest.fn(),
  deleteFlow: jest.fn(),
  downloadSavedFlowTracks: jest.fn(() => Promise.resolve()),
  getPlaylistCoverPick: jest.fn(() => Promise.resolve(null)),
  setFlowEnabled: jest.fn(() => Promise.resolve()),
  startFlow: jest.fn(),
  convertFlowToStaticPlaylist: jest.fn(),
  updateSharedPlaylist: jest.fn(),
  deleteSharedPlaylist: jest.fn(),
  deleteSharedPlaylistTrack: jest.fn(),
  getWorkerSettings: jest.fn(),
  updateWorkerSettings: jest.fn(),
  getFlowArtworkSource: jest.fn(() => ({ uri: "http://test/cover" })),
}));

let mockPermissions: Record<string, boolean>;
jest.mock("@/contexts/auth-context", () => ({
  useAuth: jest.fn(() => ({
    serverUrl: "http://test",
    token: "token",
    user: { id: 1, role: "user", permissions: mockPermissions },
  })),
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

jest.mock("expo-localization", () => ({
  getCalendars: jest.fn(() => [{ uses24hourClock: true }]),
}));

const mockBack = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  const { Stack } = require("@/test-support/expo-router-stack");
  // Cancel is a top-bar button, pressable here by its title.
  const Button = ({ children, disabled, onPress }: any) =>
    React.createElement(
      Pressable,
      { accessibilityRole: "button", disabled, onPress },
      React.createElement(Text, null, children),
    );
  return {
    Stack: {
      ...Stack,
      Toolbar: Object.assign(({ children }: any) => children, {
        ...Stack.Toolbar,
        Button,
      }),
    },
    useFocusEffect: jest.fn(),
    useLocalSearchParams: jest.fn(),
    useRouter: jest.fn(() => ({
      back: mockBack,
      push: jest.fn(),
      replace: mockReplace,
    })),
  };
});

jest.mock("expo-image", () => ({ Image: () => null }));

// The header's Save is native on each platform.
jest.mock("@/components/ui/SaveToolbar", () => {
  const { Pressable, Text } = require("react-native");
  return {
    SaveToolbar: ({
      disabled,
      label = "Save",
      onPress,
    }: {
      disabled?: boolean;
      label?: string;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        onPress={disabled ? undefined : onPress}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock("expo-router/react-navigation", () => ({
  useIsFocused: jest.fn(() => true),
}));

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Alert } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  createFlow,
  downloadSavedFlowTracks,
  setFlowEnabled,
  updateFlow,
} from "@/lib/api/flow";
import { flowKeys } from "@/lib/query-keys";
import type { Flow, FlowJob } from "@/lib/types/flow";
import { flowFixture, flowStatusFixture } from "@/test-support/flow-status";
import FlowEditScreen from "@/app/(app)/(tabs)/(flow,library,playlists,search)/flow-edit";

const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock;
const mockUpdateFlow = updateFlow as jest.Mock;
const mockCreateFlow = createFlow as jest.Mock;

// The hour menu stands in as a group of buttons, one per hour (jest-setup).
// The clock is mocked to 24 hours, so each is named like "09:00".
function hourOption(label: string) {
  return within(screen.getByLabelText("Refresh time")).getByLabelText(label);
}

const flow = flowFixture({
  name: "Morning Mix",
  size: 30,
  mix: {
    discover: 50,
    mix: 30,
    trending: 20,
    focus: 0,
    newReleases: 0,
    favorites: 0,
  },
  scheduleDays: [1, 3],
  scheduleTime: "09:00",
});

const status = flowStatusFixture({ flows: [flow] });

function pressSave() {
  return fireEvent.press(screen.getByText("Save"));
}

function toggle(label: string, value: boolean) {
  return act(() => {
    fireEvent(screen.getByLabelText(label), "valueChange", value);
  });
}

async function renderScreen(flowOverrides?: Partial<Flow>, jobs?: FlowJob[]) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      // Unmounting the screen arms a gc timer per mutation, and React Query's
      // default of 5 minutes outlives the test and stops Jest from exiting.
      // Infinity (as above for queries) is skipped rather than scheduled, but
      // mutations need a real cache entry here, so use 0 to let it fire at once.
      mutations: { gcTime: 0 },
    },
  });
  client.setQueryData(
    flowKeys.status(),
    flowOverrides
      ? { ...status, flows: [{ ...flow, ...flowOverrides }] }
      : status,
  );
  if (jobs) client.setQueryData(flowKeys.jobs("flow-1"), jobs);
  const utils = await render(
    <QueryClientProvider client={client}>
      <FlowEditScreen />
    </QueryClientProvider>,
  );
  return { client, ...utils };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockUseLocalSearchParams.mockReturnValue({ id: "flow-1" });
  mockPermissions = { accessFlows: true, addAlbum: true };
});

describe("FlowEditScreen (editing)", () => {
  it("hydrates the form from the cached flow", async () => {
    const { getByDisplayValue } = await renderScreen();

    expect(hourOption("09:00")).toBeSelected();
    expect(getByDisplayValue("Morning Mix")).toBeTruthy();
  });

  it("keeps the draft when fresh status data lands in the cache (#138)", async () => {
    const { client, getByDisplayValue } = await renderScreen();

    await fireEvent.press(hourOption("14:00"));
    expect(hourOption("14:00")).toBeSelected();

    // Simulate a 3s status poll delivering server-side changes mid-edit.
    await act(() => {
      client.setQueryData(flowKeys.status(), {
        ...status,
        flows: [{ ...flow, name: "Renamed Elsewhere", scheduleTime: "07:00" }],
      });
    });

    expect(hourOption("14:00")).toBeSelected();
    expect(getByDisplayValue("Morning Mix")).toBeTruthy();
  });

  it("saves the edited schedule time", async () => {
    mockUpdateFlow.mockResolvedValue({ ...flow, scheduleTime: "14:00" });
    await renderScreen();

    await fireEvent.press(hourOption("14:00"));
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ scheduleTime: "14:00" }),
      ),
    );
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it("preserves recordHistory through an unrelated edit (#198)", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { gcTime: 0 },
      },
    });
    client.setQueryData(flowKeys.status(), status);
    mockUpdateFlow.mockResolvedValue(flow);
    await render(
      <QueryClientProvider client={client}>
        <FlowEditScreen />
      </QueryClientProvider>,
    );

    await fireEvent.press(hourOption("14:00"));
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ recordHistory: true, scheduleTime: "14:00" }),
      ),
    );
  });

  it("saves Scrobble Plays turned off", async () => {
    mockUpdateFlow.mockResolvedValue({ ...flow, recordHistory: false });
    await renderScreen();

    await toggle("Scrobble Plays", false);
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ recordHistory: false }),
      ),
    );
  });

  it("saves Show in Playlists as Aurral's Show in Library", async () => {
    mockUpdateFlow.mockResolvedValue({ ...flow, showInLibrary: true });
    await renderScreen();

    await toggle("Show in Playlists", true);
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ showInLibrary: true }),
      ),
    );
  });

  it("turns on automatic downloads and offers the picks saved while it was off", async () => {
    mockUpdateFlow.mockResolvedValue({ ...flow, autoDownload: true });
    await renderScreen({ autoDownload: false }, [
      { id: "s", status: "saved" } as FlowJob,
      { id: "d", status: "done" } as FlowJob,
    ]);

    await toggle("Download Automatically", true);
    await pressSave();
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "Download the Saved Track?",
        "New tracks download automatically from now on.",
        expect.any(Array),
      ),
    );
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    await act(() =>
      buttons.find((b: { text: string }) => b.text === "Download").onPress(),
    );

    expect(mockUpdateFlow).toHaveBeenCalledWith(
      "flow-1",
      expect.objectContaining({ autoDownload: true }),
    );
    expect(downloadSavedFlowTracks).toHaveBeenCalledWith("flow-1");
  });

  it("leaves out automatic downloads without permission to download", async () => {
    mockPermissions = { accessFlows: true };
    await renderScreen();

    expect(screen.queryByLabelText("Download Automatically")).toBeNull();
    expect(screen.getByLabelText("Scrobble Plays")).toBeTruthy();
  });

  // Turning a flow off deletes its tracks, so the switch asks first.
  it("turns the flow off at once, but only once confirmed", async () => {
    await renderScreen();

    await toggle("Flow On", false);
    expect(setFlowEnabled).not.toHaveBeenCalled();
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    await act(() =>
      buttons.find((b: { text: string }) => b.text === "Turn Off").onPress(),
    );

    expect(setFlowEnabled).toHaveBeenCalledWith("flow-1", false);
    expect(mockUpdateFlow).not.toHaveBeenCalled();
  });

  it("keeps a flow's downloads turned off through an unrelated edit", async () => {
    mockUpdateFlow.mockResolvedValue(flow);
    await renderScreen({ autoDownload: false });

    await fireEvent.press(hourOption("14:00"));
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ scheduleTime: "14:00", autoDownload: false }),
      ),
    );
  });

  it("hydrates the year range from the cached flow, and says it in the recipe", async () => {
    const { getByTestId, getByText } = await renderScreen({
      yearFrom: 1990,
      yearTo: 1999,
    });

    expect(getByTestId("year-from-input").props.value).toBe("1990");
    expect(getByTestId("year-to-input").props.value).toBe("1999");
    expect(
      getByText("Recommendations, Library, and Trending · 1990 to 1999"),
    ).toBeTruthy();
  });

  // The form posts both bounds on every save, so an unseeded field would send
  // null and wipe a range set on another client (#207).
  it("resends the stored year range when an unrelated field changes", async () => {
    mockUpdateFlow.mockResolvedValue(flow);
    await renderScreen({
      yearFrom: 1990,
      yearTo: 1999,
    });

    await fireEvent.press(hourOption("14:00"));
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({
          scheduleTime: "14:00",
          yearFrom: 1990,
          yearTo: 1999,
        }),
      ),
    );
  });

  it("saves an edited year range", async () => {
    mockUpdateFlow.mockResolvedValue(flow);
    const { getByTestId } = await renderScreen();

    await act(() => {
      fireEvent.changeText(getByTestId("year-from-input"), "1975");
    });
    await act(() => {
      fireEvent.changeText(getByTestId("year-to-input"), "1985");
    });
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ yearFrom: 1975, yearTo: 1985 }),
      ),
    );
  });

  it("clears the range by sending null for an emptied bound", async () => {
    mockUpdateFlow.mockResolvedValue(flow);
    const { getByTestId } = await renderScreen({
      yearFrom: 1990,
      yearTo: 1999,
    });

    await act(() => {
      fireEvent.changeText(getByTestId("year-from-input"), "");
    });
    await act(() => {
      fireEvent.changeText(getByTestId("year-to-input"), "");
    });
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({ yearFrom: null, yearTo: null }),
      ),
    );
  });

  it("drops non-digits from a year bound", async () => {
    const { getByTestId } = await renderScreen();

    await act(() => {
      fireEvent.changeText(getByTestId("year-from-input"), "19a9-0");
    });

    expect(getByTestId("year-from-input").props.value).toBe("1990");
  });

  it("blocks the save when the range is inverted", async () => {
    const { getByTestId, getByText } = await renderScreen();

    await act(() => {
      fireEvent.changeText(getByTestId("year-from-input"), "1999");
    });
    await act(() => {
      fireEvent.changeText(getByTestId("year-to-input"), "1990");
    });
    await pressSave();

    await waitFor(() =>
      expect(
        getByText("The second year can't be before the first."),
      ).toBeTruthy(),
    );
    expect(mockUpdateFlow).not.toHaveBeenCalled();
  });

  it("blocks the save when a bound is not a 4-digit year", async () => {
    const { getByTestId, getByText } = await renderScreen();

    await act(() => {
      fireEvent.changeText(getByTestId("year-from-input"), "199");
    });
    await pressSave();

    await waitFor(() => expect(getByText("Use a 4-digit year")).toBeTruthy());
    expect(mockUpdateFlow).not.toHaveBeenCalled();
  });

  // The server replaces the whole mix on save, so a source the form drops comes
  // back as 0. The Artists and Tags share here has only recent listening to
  // search from. Aurral sends shares; the web sends them back as counts, with
  // their total as the size.
  it("keeps new releases, favorites, recent listening and excluded tags through an unrelated edit (#280)", async () => {
    mockUpdateFlow.mockResolvedValue(flow);
    await renderScreen({
      mix: {
        discover: 20,
        mix: 0,
        trending: 0,
        focus: 30,
        newReleases: 30,
        favorites: 20,
      },
      recentListening: true,
      excludeTags: ["christmas"],
    });

    await fireEvent.press(hourOption("14:00"));
    await pressSave();

    await waitFor(() =>
      expect(mockUpdateFlow).toHaveBeenCalledWith(
        "flow-1",
        expect.objectContaining({
          scheduleTime: "14:00",
          size: 30,
          mix: {
            discover: 6,
            mix: 0,
            trending: 0,
            focus: 9,
            newReleases: 9,
            favorites: 6,
          },
          recentListening: true,
          excludeTags: ["christmas"],
        }),
      ),
    );
  });

  it("shows a not-found state when the flow is missing from the cache", async () => {
    mockUseLocalSearchParams.mockReturnValue({ id: "missing-flow" });
    const { getByText } = await renderScreen();

    expect(getByText("Flow not found.")).toBeTruthy();
  });
});

describe("FlowEditScreen (creating)", () => {
  beforeEach(() => {
    mockUseLocalSearchParams.mockReturnValue({});
    mockCreateFlow.mockResolvedValue({ ...flow, id: "flow-new" });
  });

  function pressCreate() {
    return fireEvent.press(screen.getByText("Create"));
  }

  async function addTag(placeholder: string, tag: string) {
    const input = screen.getByPlaceholderText(placeholder);
    await act(() => {
      fireEvent.changeText(input, tag);
    });
    await act(() => {
      fireEvent(input, "submitEditing");
    });
  }

  it("creates a flow by track counts, turns it on, and opens it", async () => {
    await renderScreen();

    await fireEvent.press(screen.getByLabelText("New Releases tracks, more"));
    await fireEvent.press(screen.getByLabelText("Favorites tracks, more"));
    await fireEvent.press(
      screen.getByLabelText("Artists and Tags tracks, more"),
    );
    await toggle("Also Use My Recent Listening", true);
    await addTag("Add a tag, like christmas", "christmas");
    await pressCreate();

    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(mockCreateFlow.mock.calls[0][0]).toMatchObject({
      name: "Discover",
      size: 45,
      mix: {
        discover: 10,
        mix: 10,
        trending: 10,
        focus: 5,
        newReleases: 5,
        favorites: 5,
      },
      recentListening: true,
      excludeTags: ["christmas"],
      autoDownload: true,
    });
    expect(setFlowEnabled).toHaveBeenCalledWith("flow-new", true);
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/flow/[id]",
      params: { id: "flow-new" },
    });
  });

  // Aurral makes a flow off, and takes Show in Library only as a change.
  it("leaves a new flow off when asked, and sets Show in Playlists after making it", async () => {
    await renderScreen();

    await toggle("Flow On", false);
    await toggle("Show in Playlists", true);
    await pressCreate();

    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(mockCreateFlow.mock.calls[0][0]).not.toHaveProperty("showInLibrary");
    expect(mockUpdateFlow).toHaveBeenCalledWith("flow-new", {
      showInLibrary: true,
    });
    expect(setFlowEnabled).not.toHaveBeenCalled();
  });

  it("takes a typed track count, held to 100 a source", async () => {
    await renderScreen();
    const newReleases = screen.getByLabelText("New Releases tracks");

    await act(() => {
      fireEvent.changeText(newReleases, "250");
    });
    expect(newReleases.props.value).toBe("100");
    await act(() => {
      fireEvent.changeText(newReleases, "25");
    });
    await pressCreate();

    await waitFor(() => expect(mockCreateFlow).toHaveBeenCalled());
    expect(mockCreateFlow.mock.calls[0][0]).toMatchObject({
      size: 55,
      mix: { discover: 10, mix: 10, trending: 10, focus: 0, newReleases: 25 },
    });
  });

  it("names a new flow past the ones taken", async () => {
    mockUseLocalSearchParams.mockReturnValue({});
    await renderScreen({ name: "Discover" });

    expect(screen.getByDisplayValue("Discover 2")).toBeTruthy();
  });

  it("moves a tag typed with a leading minus to the skipped tags", async () => {
    await renderScreen();

    await addTag("Any tag, like hip hop or 80s", "ambient");
    await addTag("Any tag, like hip hop or 80s", "-christmas");
    await pressCreate();

    await waitFor(() => expect(mockCreateFlow).toHaveBeenCalled());
    expect(mockCreateFlow.mock.calls[0][0]).toMatchObject({
      tags: ["ambient"],
      excludeTags: ["christmas"],
    });
  });

  it("won't create Artists and Tags with nothing to search from", async () => {
    await renderScreen();
    const note =
      "Add an artist, turn on recent listening, or add a tag under Filters. Until then this flow can't save.";

    await fireEvent.press(
      screen.getByLabelText("Artists and Tags tracks, more"),
    );
    await pressCreate();
    expect(await screen.findByText(note)).toBeTruthy();
    expect(mockCreateFlow).not.toHaveBeenCalled();

    await toggle("Also Use My Recent Listening", true);

    await waitFor(() => expect(screen.queryByText(note)).toBeNull());
  });

  it("won't create a flow with no tracks", async () => {
    await renderScreen();
    for (const source of ["Discover", "Library", "Trending"]) {
      await fireEvent.press(screen.getByLabelText(`${source} tracks, fewer`));
      await fireEvent.press(screen.getByLabelText(`${source} tracks, fewer`));
    }

    await pressCreate();

    expect(
      await screen.findByText("Add tracks from at least one source."),
    ).toBeTruthy();
    expect(mockCreateFlow).not.toHaveBeenCalled();
  });
});
