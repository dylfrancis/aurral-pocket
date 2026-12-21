jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

let mockUser: {
  id: number;
  role?: string;
  permissions?: { shareFiles: boolean };
} | null = null;
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock("@/lib/api/share-links", () => ({
  ...jest.requireActual("@/lib/api/share-links"),
  getShareAvailability: jest.fn(),
  createShareLink: jest.fn(),
  createPlainShareLink: jest.fn(),
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// Artwork isn't what the sheet decides.
jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

jest.mock("@/components/settings/SettingsSwitch", () =>
  require("@/test-support/settings-switch"),
);

jest.mock("@/components/ui/MenuPicker", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    MenuPicker: ({ options, value, onChange }: any) =>
      React.createElement(
        View,
        null,
        options.map((option: any) =>
          React.createElement(
            Pressable,
            {
              key: option.value,
              accessibilityState: { selected: option.value === value },
              onPress: () => onChange(option.value),
            },
            React.createElement(Text, null, option.label),
          ),
        ),
      ),
  };
});

import { useState } from "react";
import { Share } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Burnt from "burnt";
import * as Clipboard from "expo-clipboard";
import { ShareSheet } from "@/components/share/ShareSheet";
import { ApiError } from "@/lib/api/client";
import {
  createPlainShareLink,
  createShareLink,
  getShareAvailability,
} from "@/lib/api/share-links";
import { albumShareTarget, type ShareTarget } from "@/lib/share-links";

const mockAvailability = getShareAvailability as jest.Mock;
const mockCreate = createShareLink as jest.Mock;
const mockCreatePlain = createPlainShareLink as jest.Mock;

const URL = "https://aurral.org/s/sAbCdEfGhIjKlMnO";
const ALBUM_MBID = "b1392450-e666-3926-a536-22c65f834433";

const LIBRARY_ALBUM = albumShareTarget({
  title: "OK Computer",
  artistName: "Radiohead",
  albumMbid: ALBUM_MBID,
  libraryAlbumId: "12",
})!;

let client: QueryClient;
let shareSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 1, role: "user", permissions: { shareFiles: true } };
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  shareSpy = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  mockAvailability.mockResolvedValue({ trackCount: 12, tunnelAvailable: true });
});

afterEach(() => {
  client.clear();
  shareSpy.mockRestore();
});

async function renderSheet(target: ShareTarget = LIBRARY_ALBUM) {
  await render(
    <QueryClientProvider client={client}>
      <ShareSheet target={target} onClose={jest.fn()} />
    </QueryClientProvider>,
  );
}

const button = (name: string) => screen.getByRole("button", { name });

/** What the system share sheet was handed, on either platform. */
const sharedUrls = () =>
  shareSpy.mock.calls.map(([content]) => content.url ?? content.message);

it("makes the link with the options picked, then opens the system share sheet in this one's place", async () => {
  mockCreate.mockResolvedValue({ url: URL, shareFiles: true, expiresAt: null });
  let sheetUpWhenShared: boolean | null = null;
  shareSpy.mockImplementation(async () => {
    sheetUpWhenShared = screen.queryByLabelText("Share My Files") !== null;
    return { action: Share.sharedAction, activityType: undefined };
  });
  await renderSheet();

  await fireEvent.press(await screen.findByLabelText("Share My Files"));
  await fireEvent.press(screen.getByLabelText("Allow Downloads"));
  await fireEvent.press(screen.getByText("30 Days"));
  await fireEvent.press(button("Share…"));

  expect(mockCreate).toHaveBeenCalledWith({
    refs: LIBRARY_ALBUM.refs,
    manifest: LIBRARY_ALBUM.manifest,
    shareFiles: true,
    allowDownload: true,
    expiresIn: "30d",
  });
  expect(sharedUrls()).toEqual([URL]);
  // Gone first: iOS opens no system sheet over one still closing.
  expect(sheetUpWhenShared).toBe(false);
});

it("copies the link and says so, then closes", async () => {
  mockCreate.mockResolvedValue({ url: URL, shareFiles: true, expiresAt: null });
  await renderSheet();

  await fireEvent.press(await screen.findByLabelText("Share My Files"));
  await fireEvent.press(button("Copy Link"));

  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(URL);
  expect(Burnt.toast).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Link copied", preset: "done" }),
  );
  expect(screen.queryByLabelText("Share My Files")).toBeNull();
  expect(shareSpy).not.toHaveBeenCalled();
});

it("makes a details link with Share My Files off", async () => {
  mockCreate.mockResolvedValue({
    url: URL,
    shareFiles: false,
    expiresAt: null,
  });
  await renderSheet();

  await screen.findByText(
    "Anyone with the link can play 12 songs. Your server address stays hidden.",
  );
  await fireEvent.press(button("Share…"));

  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ shareFiles: false, allowDownload: false }),
  );
  expect(sharedUrls()).toEqual([URL]);
});

it("says why files can't be shared, and still makes a details link", async () => {
  mockAvailability.mockResolvedValue({ trackCount: 0, tunnelAvailable: true });
  mockCreate.mockResolvedValue({
    url: URL,
    shareFiles: false,
    expiresAt: null,
  });
  await renderSheet();

  expect(
    await screen.findByText("Nothing from this album is in your Library yet."),
  ).toBeTruthy();
  expect(screen.getByLabelText("Share My Files")).toBeDisabled();
  await fireEvent.press(button("Copy Link"));

  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ shareFiles: false }),
  );
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(URL);
});

it("leaves out Share My Files for an account Aurral won't let share files, and still makes a details link", async () => {
  mockUser = { id: 1, role: "user", permissions: { shareFiles: false } };
  mockCreate.mockResolvedValue({
    url: URL,
    shareFiles: false,
    expiresAt: null,
  });
  await renderSheet();

  expect(screen.queryByLabelText("Share My Files")).toBeNull();
  await fireEvent.press(button("Copy Link"));

  expect(mockAvailability).not.toHaveBeenCalled();
  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ shareFiles: false, allowDownload: false }),
  );
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(URL);
});

// Aurral keeps no links for the server's own key, so the web sends a plain one.
it("makes a plain details link without a user account", async () => {
  mockUser = { id: -1 };
  mockCreatePlain.mockResolvedValue({
    url: URL,
    shareFiles: false,
    expiresAt: null,
  });
  await renderSheet();

  expect(
    screen.getByText("Sign in with a user account to share files."),
  ).toBeTruthy();
  await fireEvent.press(button("Share…"));

  expect(mockAvailability).not.toHaveBeenCalled();
  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockCreatePlain).toHaveBeenCalledWith(LIBRARY_ALBUM.manifest);
  expect(sharedUrls()).toEqual([URL]);
});

it("still shares a link that Aurral finishes after the sheet was swiped away", async () => {
  let finish: (link: object) => void = () => {};
  mockCreate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  // As the pages hold it: closing drops the target, which unmounts the sheet.
  function Page() {
    const [target, setTarget] = useState<ShareTarget | null>(LIBRARY_ALBUM);
    return <ShareSheet target={target} onClose={() => setTarget(null)} />;
  }
  await render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByLabelText("Share My Files"));
  await fireEvent.press(button("Share…"));

  await fireEvent.press(screen.getByLabelText("Dismiss sheet"));
  expect(screen.queryByLabelText("Share My Files")).toBeNull();
  await act(async () =>
    finish({ url: URL, shareFiles: true, expiresAt: null }),
  );

  expect(sharedUrls()).toEqual([URL]);
});

it("says why the link couldn't be made, and stays open to try again", async () => {
  mockCreate.mockRejectedValue(
    new ApiError(503, "Install cloudflared on your server to share playback."),
  );
  await renderSheet();

  await fireEvent.press(await screen.findByLabelText("Share My Files"));
  await fireEvent.press(button("Share…"));

  expect(
    await screen.findByText(
      "Install cloudflared on your server to share playback.",
    ),
  ).toBeTruthy();
  expect(shareSpy).not.toHaveBeenCalled();
  expect(button("Share…")).toBeEnabled();
});
