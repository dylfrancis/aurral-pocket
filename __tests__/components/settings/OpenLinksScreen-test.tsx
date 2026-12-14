jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("@/modules/link-settings", () => ({
  __esModule: true,
  default: { getLinkStates: jest.fn(), openByDefaultSettings: jest.fn() },
}));

import { AppState, type AppStateStatus } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { OpenLinksScreen } from "@/components/settings/OpenLinksScreen";
import LinkSettings from "@/modules/link-settings";

const mockLinkSettings = LinkSettings as unknown as {
  getLinkStates: jest.Mock;
  openByDefaultSettings: jest.Mock;
};

/** Each service row's value, in the page's order. */
const states = () =>
  screen
    .getAllByText(/^(On|Off|Some Links)$/)
    .map((node) => node.props.children);

const NOTHING_ON = {
  allowed: true,
  hosts: { "open.spotify.com": "none", "spotify.link": "none" },
};

it("sends people to Open by Default and shows what they turned on when they're back", async () => {
  const appState = jest.spyOn(AppState, "addEventListener");
  mockLinkSettings.getLinkStates.mockReturnValue(NOTHING_ON);
  await render(<OpenLinksScreen />);
  expect(states()).toEqual(["Off", "Off", "Off", "Off", "Off", "Off"]);

  await fireEvent.press(screen.getByText("Open by Default"));
  expect(mockLinkSettings.openByDefaultSettings).toHaveBeenCalled();

  mockLinkSettings.getLinkStates.mockReturnValue({
    allowed: true,
    hosts: { "open.spotify.com": "selected", "spotify.link": "selected" },
  });
  const onChange = appState.mock.calls.at(-1)![1] as (
    state: AppStateStatus,
  ) => void;
  await act(async () => {
    onChange("background");
    onChange("active");
  });
  // Spotify first, then Apple Music, YouTube Music, TIDAL, Deezer, song.link.
  expect(states()).toEqual(["On", "Off", "Off", "Off", "Off", "Off"]);
  appState.mockRestore();
});
