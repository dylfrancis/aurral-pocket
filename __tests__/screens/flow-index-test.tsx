jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("@expo/material-symbols/add.xml", () => "Add");
jest.mock("@expo/material-symbols/tune.xml", () => "Tune");
jest.mock("@expo/material-symbols/graphic_eq.xml", () => "GraphicEq");

jest.mock("expo-image", () => ({ Image: () => null }));

jest.mock("expo-localization", () => ({
  getCalendars: () => [{ uses24hourClock: false }],
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ token: "token", user: { username: "me" } }),
}));

// The Settings button reads the accounts, which this screen has no part in.
jest.mock("@/components/navigation/SettingsToolbar", () => ({
  SettingsToolbar: () => null,
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  // The native menu renders nothing under Jest, so each action renders as a
  // pressable labelled by its title.
  const MenuAction = ({ children, disabled, onPress }: any) =>
    React.createElement(
      Pressable,
      { disabled, onPress },
      React.createElement(Text, null, children),
    );
  const Passthrough = ({ children }: any) =>
    React.createElement(React.Fragment, null, children);
  return {
    Stack: {
      Screen: () => null,
      Toolbar: Object.assign(Passthrough, {
        Button: () => null,
        Menu: Passthrough,
        MenuAction,
      }),
    },
    useRouter: jest.fn(() => ({ push: mockPush })),
  };
});

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: jest.fn(),
}));

const mockCreateFromTemplate = jest.fn();
jest.mock("@/hooks/flow", () => ({
  useCreateFlowFromTemplate: jest.fn(() => ({
    mutate: mockCreateFromTemplate,
    isPending: false,
  })),
  useFlowStatusSuspense: jest.fn(),
  useFlowTemplates: jest.fn(() => ({
    data: [
      {
        id: "focus-listening-history",
        name: "Listening History",
        description: "Tracks based on what you've recently been listening to",
        artworkUrl: "/api/playlists/flow-templates/listening-history/cover",
        available: false,
      },
      {
        id: "release-radar",
        name: "Release Radar",
        description:
          "Up to one track from each recent album missing in your library",
        artworkUrl: "/api/playlists/flow-templates/release-radar/cover",
        available: true,
      },
    ],
  })),
}));

jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});

import { Alert } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import FlowScreen from "@/app/(app)/(tabs)/(flow)/index";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useFlowStatusSuspense, useFlowTemplates } from "@/hooks/flow";
import type { FlowStatusSnapshot } from "@/lib/types/flow";
import {
  flowFixture,
  flowStatusFixture,
  statsFixture,
} from "@/test-support/flow-status";

const mockUseHasPermission = useHasPermission as jest.Mock;
const mockUseFlowStatusSuspense = useFlowStatusSuspense as jest.Mock;

function grantPermission(granted: boolean) {
  mockUseHasPermission.mockReturnValue(() => granted);
}

function serve(status: Partial<FlowStatusSnapshot> = {}) {
  mockUseFlowStatusSuspense.mockReturnValue({
    data: flowStatusFixture(status),
    refetch: jest.fn(),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCreateFromTemplate.mockReset();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  serve();
});

describe("FlowScreen permission gate", () => {
  it("does not fetch flow status when the user lacks accessPlaylists", async () => {
    grantPermission(false);

    await render(<FlowScreen />);

    // The whole point of the gate: a link can open this screen for an account
    // without access, which must not reach the API.
    expect(mockUseFlowStatusSuspense).not.toHaveBeenCalled();
  });

  it("explains the lack of access instead of rendering an empty list", async () => {
    grantPermission(false);

    const { getByText } = await render(<FlowScreen />);

    expect(getByText("You don't have access to Flows")).toBeTruthy();
  });

  it("fetches flow status once the user has accessPlaylists", async () => {
    grantPermission(true);

    await render(<FlowScreen />);

    expect(mockUseFlowStatusSuspense).toHaveBeenCalled();
  });
});

describe("FlowScreen list", () => {
  beforeEach(() => grantPermission(true));

  it("leaves static playlists to Library", async () => {
    serve({
      flows: [flowFixture()],
      staticPlaylists: [
        {
          id: "pl-1",
          name: "Road Trip",
        } as FlowStatusSnapshot["staticPlaylists"][number],
      ],
    });

    const { getByText, queryByText } = await render(<FlowScreen />);

    expect(getByText("Chill")).toBeTruthy();
    expect(queryByText("Road Trip")).toBeNull();
  });

  it("opens a flow on its own page", async () => {
    serve({ flows: [flowFixture()] });

    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Chill"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/flow/[id]",
      params: { id: "flow-1" },
    });
  });

  // The web's order: what it's doing now, else Off, else what's missing,
  // else when it refreshes.
  it.each([
    ["when it refreshes", {}, statsFixture(), "Mondays at 6 AM"],
    [
      "how far its downloads are",
      {},
      statsFixture({ total: 2, done: 1, downloading: 1 }),
      "Downloading 1 of 2",
    ],
    ["that it's off", { enabled: false }, statsFixture({ failed: 3 }), "Off"],
    [
      "how many tracks it couldn't get",
      {},
      statsFixture({ total: 10, done: 7, failed: 3 }),
      "3 missing",
    ],
  ])("says %s", async (_case, flow, stats, line) => {
    serve({ flows: [flowFixture(flow)], flowStats: { "flow-1": stats } });

    const { getByText } = await render(<FlowScreen />);

    expect(getByText(line)).toBeTruthy();
  });

  it("says what each flow plays, and whose it is when it's someone else's", async () => {
    serve({
      flows: [
        flowFixture({ ownerUsername: "me" }),
        flowFixture({
          id: "flow-2",
          name: "Shared",
          ownerUsername: "alex",
          mix: {
            discover: 0,
            mix: 50,
            trending: 50,
            focus: 0,
            newReleases: 0,
            favorites: 0,
          },
          excludeTags: ["christmas"],
        }),
        flowFixture({
          id: "flow-3",
          name: "Old Loves",
          ownerUsername: "me",
          mix: {
            discover: 0,
            mix: 0,
            trending: 0,
            focus: 0,
            newReleases: 0,
            favorites: 100,
          },
        }),
      ],
    });

    const { getByText } = await render(<FlowScreen />);

    expect(getByText("Your recommendations")).toBeTruthy();
    expect(
      getByText("alex · Library and Trending · not christmas"),
    ).toBeTruthy();
    expect(getByText("Your favorites")).toBeTruthy();
  });
});

describe("FlowScreen with no flows yet", () => {
  beforeEach(() => grantPermission(true));

  it("lists the starters, and won't make one it can't build yet", async () => {
    const { getAllByText, getByText } = await render(<FlowScreen />);

    expect(
      getByText(
        "Playlists that refresh themselves on a schedule. Pick one to start. You can change anything later.",
      ),
    ).toBeTruthy();
    // The menu lists them too.
    const [, starter] = getAllByText("Listening History");
    expect(
      getByText("Needs listening history. Play some music first."),
    ).toBeTruthy();
    await fireEvent.press(starter);
    expect(mockCreateFromTemplate).not.toHaveBeenCalled();
  });

  it("offers to try the starters again when they didn't load", async () => {
    const refetch = jest.fn();
    (useFlowTemplates as jest.Mock).mockReturnValueOnce({
      data: undefined,
      isError: true,
      refetch,
    });

    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Try Again"));

    expect(getByText("Couldn't load the starters.")).toBeTruthy();
    expect(refetch).toHaveBeenCalled();
    expect(getByText("Custom")).toBeTruthy();
  });

  it("opens the custom flow form from Custom", async () => {
    const { getByText } = await render(<FlowScreen />);

    await fireEvent.press(getByText("Custom"));

    expect(mockPush).toHaveBeenCalledWith("/flow-edit");
  });
});

describe("FlowScreen new flow menu", () => {
  beforeEach(() => {
    grantPermission(true);
    // With a flow listed, only the menu offers the templates.
    serve({ flows: [flowFixture()] });
  });

  it("opens the custom flow form", async () => {
    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Custom Flow"));

    expect(mockPush).toHaveBeenCalledWith("/flow-edit");
  });

  it("creates a flow from a template and opens it", async () => {
    mockCreateFromTemplate.mockImplementation((_template, { onSuccess }) =>
      onSuccess({ id: "flow-new" }),
    );

    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Release Radar"));

    expect(mockCreateFromTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "release-radar", name: "Release Radar" }),
      expect.anything(),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/flow/[id]",
      params: { id: "flow-new" },
    });
  });

  it("lists an unavailable template but won't create it", async () => {
    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Listening History"));

    expect(mockCreateFromTemplate).not.toHaveBeenCalled();
  });

  it("shows why a template flow couldn't be created", async () => {
    const reason = '"Release Radar" is already used by a flow or a playlist.';
    mockCreateFromTemplate.mockImplementation((_template, { onError }) =>
      onError(new Error(reason)),
    );

    const { getByText } = await render(<FlowScreen />);
    await fireEvent.press(getByText("Release Radar"));

    expect(Alert.alert).toHaveBeenCalledWith("Couldn't Create Flow", reason);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
