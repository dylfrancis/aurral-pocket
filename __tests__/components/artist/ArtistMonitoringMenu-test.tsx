jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("@/lib/api/library", () => ({
  getArtistMonitoring: jest.fn(),
  setArtistMonitoring: jest.fn(),
}));

const mockHasPermission = jest.fn((_permission: string) => true);
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => mockHasPermission,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@/components/settings/SettingsSwitch", () => ({
  SettingsSwitch: () => null,
}));

// The native menu renders nothing under Jest, so each item is a pressable that
// says whether it is on.
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  const { isMenuActionOn } = require("@/test-support/menu-action");
  return {
    Stack: {
      Toolbar: {
        Menu: ({ title, children }: any) =>
          React.createElement(View, { accessibilityLabel: title }, children),
        MenuAction: ({ children, disabled, onPress, ...item }: any) =>
          React.createElement(
            Pressable,
            {
              accessibilityRole: "menuitem",
              accessibilityState: { selected: isMenuActionOn(item) },
              disabled,
              onPress,
            },
            React.createElement(Text, null, children),
          ),
      },
    },
  };
});

jest.mock("@/components/ui/PillRow", () => ({ PillRow: () => null }));
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Burnt from "burnt";
import { useArtistMonitoringMenu } from "@/components/artist/ArtistMonitoringMenu";
import { getArtistMonitoring, setArtistMonitoring } from "@/lib/api/library";
import type {
  ArtistMonitoringState,
  MonitoringRules,
} from "@/lib/types/monitoring";

const mockGetMonitoring = getArtistMonitoring as jest.Mock;
const mockSetMonitoring = setArtistMonitoring as jest.Mock;

const MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

const DEFAULT_RULES: MonitoringRules = {
  catalog: "all",
  sinceYear: null,
  latestCount: 1,
  newReleases: true,
  types: ["album", "ep"],
  extraTypes: [],
  edition: "standard",
  topTracks: 0,
};

const OWN_RULES: MonitoringRules = {
  ...DEFAULT_RULES,
  catalog: "latest",
  latestCount: 3,
  types: ["album"],
  topTracks: 10,
};

const state = (
  overrides: Partial<ArtistMonitoringState>,
): ArtistMonitoringState => ({
  added: true,
  monitored: true,
  useDefault: true,
  rules: DEFAULT_RULES,
  defaultRules: DEFAULT_RULES,
  ...overrides,
});

const clients: QueryClient[] = [];

function Page({ mbid }: { mbid?: string }) {
  const { menu, sheet } = useArtistMonitoringMenu(mbid, "Radiohead");
  return (
    <>
      {menu}
      {sheet}
    </>
  );
}

async function renderMenu(mbid: string | undefined = MBID) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(client);
  await render(
    <QueryClientProvider client={client}>
      <Page mbid={mbid} />
    </QueryClientProvider>,
  );
}

const choice = (name: string) => screen.findByRole("menuitem", { name });

beforeEach(() => {
  jest.clearAllMocks();
  mockHasPermission.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

describe("the artist's Monitoring menu", () => {
  it.each([
    ["the default rules", state({}), "Default Rules"],
    [
      "its own rules",
      state({ useDefault: false, rules: OWN_RULES }),
      "Custom Rules…",
    ],
    [
      "no monitoring",
      state({ monitored: false, useDefault: true, rules: null }),
      "Not Monitored",
    ],
  ])("checks only the choice of an artist on %s", async (_case, data, on) => {
    mockGetMonitoring.mockResolvedValue(data);
    await renderMenu();
    await choice(on);

    expect(screen.getAllByRole("menuitem", { selected: true })).toEqual([
      await choice(on),
    ]);
  });

  it.each([
    ["Not Monitored", state({}), { monitored: false }],
    [
      "Default Rules",
      state({ useDefault: false, rules: OWN_RULES }),
      { monitored: true, useDefault: true },
    ],
  ])("switches to %s", async (item, monitoring, sent) => {
    mockGetMonitoring.mockResolvedValue(monitoring);
    mockSetMonitoring.mockResolvedValue({ monitored: false });
    await renderMenu();
    await fireEvent.press(await choice(item));

    expect(mockSetMonitoring).toHaveBeenCalledWith(MBID, sent);
  });

  it("says what a change queued", async () => {
    mockGetMonitoring.mockResolvedValue(
      state({ monitored: false, rules: null }),
    );
    mockSetMonitoring.mockResolvedValue({
      monitored: true,
      useDefault: true,
      rules: DEFAULT_RULES,
      defaultRules: DEFAULT_RULES,
      monitoring: {
        queued: true,
        releaseGroupIds: ["rg-1", "rg-2"],
        topTracks: [],
      },
    });
    await renderMenu();
    await fireEvent.press(await choice("Default Rules"));

    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Monitoring Radiohead",
        message: "Queued 2 releases",
      }),
    );
  });

  it("edits the artist's own rules, not the defaults", async () => {
    mockGetMonitoring.mockResolvedValue(
      state({ useDefault: false, rules: OWN_RULES }),
    );
    mockSetMonitoring.mockResolvedValue({
      monitored: true,
      useDefault: false,
      rules: { ...OWN_RULES, topTracks: 11 },
      defaultRules: DEFAULT_RULES,
    });
    await renderMenu();
    const customRules = await choice("Custom Rules…");
    expect(screen.queryByText("Save")).toBeNull();
    await fireEvent.press(customRules);

    await fireEvent.press(screen.getByLabelText("Top Tracks, more"));
    await fireEvent.press(screen.getByText("Save"));

    expect(mockSetMonitoring).toHaveBeenCalledWith(MBID, {
      monitored: true,
      useDefault: false,
      rules: { ...OWN_RULES, topTracks: 11 },
    });
    expect(screen.queryByText("Save")).toBeNull();
  });

  it("only shows the monitoring to someone who can't change it", async () => {
    mockHasPermission.mockImplementation(
      (permission) => permission !== "changeMonitoring",
    );
    mockGetMonitoring.mockResolvedValue(state({}));
    await renderMenu();
    await fireEvent.press(await choice("Not Monitored"));

    expect(
      screen.getByRole("menuitem", { name: "Default Rules", selected: true }),
    ).toBeTruthy();
    expect(mockSetMonitoring).not.toHaveBeenCalled();
  });

  it("isn't offered when Aurral has no monitoring for the artist", async () => {
    mockGetMonitoring.mockResolvedValue(state({ added: false }));
    await renderMenu();
    await waitFor(() => expect(mockGetMonitoring).toHaveBeenCalled());

    expect(screen.queryByLabelText("Monitoring")).toBeNull();
  });
});
