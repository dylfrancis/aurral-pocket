jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "dark",
}));

jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

// SwiftUI or Compose. It stands in as one button.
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

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

let mockHasAccount = true;
jest.mock("@/hooks/share/use-share-links", () => ({
  useHasUserAccount: () => mockHasAccount,
}));

const mockGetMyTheme = jest.fn();
jest.mock("@/lib/api/me", () => ({
  getMyTheme: () => mockGetMyTheme(),
  updateMyTheme: async (theme: unknown) => ({ theme }),
}));

import * as Burnt from "burnt";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { AccentScreen } from "@/components/settings/AccentScreen";
import { AccentSheet } from "@/components/settings/AccentSheet";
import { AppearanceScreen } from "@/components/settings/AppearanceScreen";
import { ThemeScreen } from "@/components/settings/ThemeScreen";
import { AppStorage } from "@/lib/storage";
import { DEFAULT_THEME_SETTINGS } from "@/lib/theme/document";
import { getThemeSettings, openAccountTheme } from "@/lib/theme/store";
import type { ThemeSettings } from "@/lib/types/theme";

const renderScreen = (screenElement: ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })}
    >
      {screenElement}
    </QueryClientProvider>,
  );

async function openWith(change: Partial<ThemeSettings>) {
  await AppStorage.setAccountTheme({ ...DEFAULT_THEME_SETTINGS, ...change });
  await openAccountTheme();
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockHasAccount = true;
  mockGetMyTheme.mockResolvedValue({ theme: null });
  await AsyncStorage.clear();
  await openWith({});
});

describe("Appearance", () => {
  it("names the theme and accent, and changes the color scheme and Immersive Mode", async () => {
    await openWith({ accent: "#123456" });
    await renderScreen(<AppearanceScreen />);

    expect(screen.getByText("Aurral")).toBeTruthy();
    expect(screen.getByText("Custom")).toBeTruthy();

    await fireEvent.press(screen.getByText("Light"));
    await fireEvent.press(screen.getByLabelText("Immersive Mode"));

    expect(getThemeSettings().document).toMatchObject({
      appearance: "light",
      matchArtwork: false,
    });
  });

  it("leaves Sync with Aurral off, and says so, when the server can't be reached", async () => {
    await openWith({ syncs: false });
    mockGetMyTheme.mockRejectedValue(new Error("No connection"));
    await renderScreen(<AppearanceScreen />);

    await fireEvent.press(screen.getByLabelText("Sync with Aurral"));

    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't sync your theme" }),
    );
    expect(screen.getByLabelText("Sync with Aurral")).not.toBeChecked();
  });

  it("offers no sync to a session without a user account", async () => {
    mockHasAccount = false;
    await renderScreen(<AppearanceScreen />);

    expect(screen.queryByText("Sync with Aurral")).toBeNull();
  });
});

describe("Theme", () => {
  it("picks a theme, or a custom one made on the web", async () => {
    await openWith({
      document: {
        ...DEFAULT_THEME_SETTINGS.document,
        themes: [
          {
            id: "custom-dusk",
            name: "Dusk",
            dark: { background: "#1b1d2a", accent: "#c3a6ff" },
          },
        ],
      },
    });
    await renderScreen(<ThemeScreen />);

    await fireEvent.press(screen.getByText("Nord"));
    expect(getThemeSettings().document.themeId).toBe("nord");

    await fireEvent.press(screen.getByText("Dusk"));
    expect(getThemeSettings().document.themeId).toBe("custom-dusk");
  });
});

describe("Accent", () => {
  it("picks a color over the theme's own, and goes back to it", async () => {
    await renderScreen(<AccentScreen />);

    await fireEvent.press(screen.getByText("Lime"));
    expect(getThemeSettings().accent).toBe("#84cc16");

    await fireEvent.press(screen.getByText("Theme Default"));
    expect(getThemeSettings().accent).toBeNull();
  });

  it("takes a typed hex code in the sheet, once it's a whole one", async () => {
    const onPick = jest.fn();
    await renderScreen(
      <AccentSheet color="#84cc16" onPick={onPick} onDismiss={() => {}} />,
    );
    const field = screen.getByLabelText("Hex code");

    await fireEvent.changeText(field, "#3b8");
    await fireEvent.changeText(field, "#3b82");
    await fireEvent.press(screen.getByText("Use Color"));
    expect(onPick).not.toHaveBeenCalled();

    await fireEvent.changeText(field, "3B82F6");
    await fireEvent.press(screen.getByText("Use Color"));
    expect(onPick).toHaveBeenCalledWith("#3b82f6");
  });

  it("shows a slid color's hex code, changing only what was slid", async () => {
    await renderScreen(
      <AccentSheet color="#ff0000" onPick={() => {}} onDismiss={() => {}} />,
    );

    await act(async () =>
      screen.getByLabelText("Hue").props.onValueChange(120),
    );
    expect(screen.getByLabelText("Hex code").props.value).toBe("#00ff00");

    await act(async () =>
      screen.getByLabelText("Brightness").props.onValueChange(0.5),
    );
    expect(screen.getByLabelText("Hex code").props.value).toBe("#008000");
  });
});
