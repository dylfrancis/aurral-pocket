jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

// The switch is native. Its stand-in reports the other value on a press.
jest.mock("@/components/settings/SettingsSwitch", () => {
  const React = require("react");
  const { Pressable } = require("react-native");
  return {
    SettingsSwitch: ({ value, onChange, accessibilityLabel }: any) =>
      React.createElement(Pressable, {
        accessibilityRole: "switch",
        accessibilityLabel,
        accessibilityState: { checked: value },
        onPress: () => onChange(!value),
      }),
  };
});

jest.mock("@/hooks/me/use-listening-history", () => ({
  useListeningHistory: () => ({ data: undefined, isError: false }),
}));

jest.mock("@/hooks/me/use-scrobbling", () => ({
  useScrobbleStatus: () => ({ data: undefined, isError: false }),
}));

jest.mock("@/modules/discord", () => ({
  isDiscordAvailable: true,
  discordNeedsSignIn: true,
}));

const mockDiscord = { linked: false, error: null, song: null };
jest.mock("@/lib/discord", () => ({
  linkDiscord: jest.fn(),
  unlinkDiscord: jest.fn(),
  useDiscord: () => mockDiscord,
}));

jest.mock("@/lib/accounts", () => ({
  useAccounts: () => ({ syncsSettings: false }),
}));

jest.mock("@/lib/player/playback-settings", () => ({
  usePlaybackSettings: () => ({ discordTrackLinks: false }),
  setPlaybackSettings: jest.fn(),
}));

import React from "react";
import { Alert } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { ListeningScreen } from "@/components/settings/ListeningScreen";
import { linkDiscord } from "@/lib/discord";
import { setPlaybackSettings } from "@/lib/player/playback-settings";

/** Read where it's used, so a test can switch platforms. */
const discordModule = jest.requireMock("@/modules/discord");

beforeEach(() => {
  jest.clearAllMocks();
  mockDiscord.linked = false;
  discordModule.discordNeedsSignIn = true;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("ListeningScreen's Discord section", () => {
  // Discord's own screen asks for the friends list and invites too.
  it("says what Discord will ask for before it opens", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = await render(<ListeningScreen />);

    await fireEvent.press(screen.getByText("Connect Discord"));

    expect(linkDiscord).not.toHaveBeenCalled();
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe("Connect Discord?");
    expect(message).toContain("friends list");
    buttons?.find((button) => button.text === "Continue")?.onPress?.();
    expect(linkDiscord).toHaveBeenCalledTimes(1);
  });

  // Android hands the song to the Discord app, which asks for nothing.
  it("connects straight away where there's no sign-in", async () => {
    discordModule.discordNeedsSignIn = false;
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = await render(<ListeningScreen />);

    await fireEvent.press(screen.getByText("Connect Discord"));

    expect(alert).not.toHaveBeenCalled();
    expect(linkDiscord).toHaveBeenCalledTimes(1);
  });

  it("offers Share Track Details once Discord is connected", async () => {
    const screen = await render(<ListeningScreen />);
    expect(screen.queryByLabelText("Share Track Details")).toBeNull();

    mockDiscord.linked = true;
    await screen.rerender(<ListeningScreen />);
    await fireEvent.press(screen.getByLabelText("Share Track Details"));

    expect(setPlaybackSettings).toHaveBeenCalledWith({
      discordTrackLinks: true,
    });
  });
});
