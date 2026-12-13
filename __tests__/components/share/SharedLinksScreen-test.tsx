jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

jest.mock("@/lib/api/share-links", () => ({
  ...jest.requireActual("@/lib/api/share-links"),
  getSharedLinks: jest.fn(),
  stopSharedLink: jest.fn(),
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

// Each platform's row is a native menu; here a row lists its actions as
// buttons.
jest.mock("@/components/share/SharedLinkRow", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    useSharedLinkRow:
      () =>
      ({ key, title, subtitle, actions }: any) =>
        React.createElement(
          View,
          { key, testID: `row-${key}` },
          React.createElement(Text, null, title),
          React.createElement(Text, null, subtitle),
          actions.map((action: any) =>
            React.createElement(
              Pressable,
              {
                key: action.key,
                accessibilityLabel: `${action.label} ${title}`,
                onPress: action.onPress,
              },
              React.createElement(Text, null, action.label),
            ),
          ),
        ),
  };
});

import { Alert, type AlertButton, Share } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Burnt from "burnt";
import * as Clipboard from "expo-clipboard";
import { SharedLinksScreen } from "@/components/share/SharedLinksScreen";
import { ApiError } from "@/lib/api/client";
import {
  getSharedLinks,
  stopSharedLink,
  type SharedLink,
} from "@/lib/api/share-links";

const mockGetLinks = getSharedLinks as jest.Mock;
const mockStop = stopSharedLink as jest.Mock;

const ALBUM_LINK: SharedLink = {
  id: "1",
  kind: "album",
  title: "OK Computer",
  artistName: "Radiohead",
  url: "https://aurral.org/s/sAbCdEfGhIjKlMnO",
  shareFiles: true,
  allowDownload: true,
  expiresAt: null,
  createdAt: 0,
};
const PLAYLIST_LINK: SharedLink = {
  ...ALBUM_LINK,
  id: "2",
  kind: "playlist",
  title: "Road Trip",
  artistName: "",
  url: "https://aurral.org/s/sPpLlAaYyLlIiSsT",
  shareFiles: false,
  allowDownload: false,
};

let client: QueryClient;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockGetLinks.mockResolvedValue({
    links: [ALBUM_LINK, PLAYLIST_LINK],
    tunnel: "online",
  });
  mockStop.mockResolvedValue(undefined);
});

afterEach(() => {
  client.clear();
  alertSpy.mockRestore();
});

async function renderScreen() {
  await render(
    <QueryClientProvider client={client}>
      <SharedLinksScreen />
    </QueryClientProvider>,
  );
}

async function pressAlertConfirm() {
  const buttons = alertSpy.mock.calls.at(-1)![2] as AlertButton[];
  await waitFor(() => {
    buttons.find((button) => button.style === "destructive")!.onPress!();
  });
}

it("lists each link with what it shares", async () => {
  await renderScreen();

  expect(await screen.findByText("OK Computer")).toBeTruthy();
  expect(
    screen.getByText(
      "Album · Radiohead · Files never expire · Downloads allowed",
    ),
  ).toBeTruthy();
  expect(screen.getByText("Playlist · Updates daily")).toBeTruthy();
});

it("says why live file links can't play while the tunnel is down", async () => {
  mockGetLinks.mockResolvedValue({
    links: [ALBUM_LINK],
    tunnel: "unreachable",
  });
  await renderScreen();

  expect(
    await screen.findByText(
      "Links can't play yet. Retrying the connection to aurral.org.",
    ),
  ).toBeTruthy();
});

it("shares a link again through the system sheet, or copies it", async () => {
  const shareSpy = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await renderScreen();

  await fireEvent.press(await screen.findByLabelText("Share Link… Road Trip"));
  const [content] = shareSpy.mock.calls[0];
  expect(content.url ?? content.message).toBe(PLAYLIST_LINK.url);

  await fireEvent.press(screen.getByLabelText("Copy Link Road Trip"));
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(PLAYLIST_LINK.url);
  shareSpy.mockRestore();
});

// Stopping takes a song, album or artist link's files and leaves its
// details. A playlist link stops working.
it.each([
  {
    link: ALBUM_LINK,
    action: "Stop Sharing Files",
    title: "Stop Sharing Files for “OK Computer”?",
    message: /The link keeps working, with the album's details only\.$/,
    done: "Stopped sharing files for OK Computer",
  },
  {
    link: PLAYLIST_LINK,
    action: "Stop Sharing",
    title: "Stop Sharing “Road Trip”?",
    message: /^The link stops working\.$/,
    done: "Stopped sharing Road Trip",
  },
])(
  "$action asks first, then stops the link and drops its row",
  async ({ link, action, title, message, done }) => {
    await renderScreen();

    await fireEvent.press(
      await screen.findByLabelText(`${action} ${link.title}`),
    );
    expect(alertSpy).toHaveBeenCalledWith(
      title,
      expect.stringMatching(message),
      expect.any(Array),
    );
    expect(mockStop).not.toHaveBeenCalled();
    await pressAlertConfirm();

    expect(mockStop).toHaveBeenCalledWith(link.id);
    await waitFor(() =>
      expect(screen.queryByTestId(`row-${link.id}`)).toBeNull(),
    );
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: done, preset: "done" }),
    );
  },
);

// Aurral has taken the files back by then, so the toast says so.
it("says the files stopped when aurral.org couldn't be updated", async () => {
  mockStop.mockRejectedValue(
    new ApiError(
      503,
      "Files stopped. Could not update the link on aurral.org. Try again.",
    ),
  );
  await renderScreen();

  await fireEvent.press(
    await screen.findByLabelText("Stop Sharing Files OK Computer"),
  );
  await pressAlertConfirm();

  await waitFor(() =>
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Files stopped, but aurral.org wasn't updated",
        preset: "error",
      }),
    ),
  );
});

it("says what to turn on when there are no links", async () => {
  mockGetLinks.mockResolvedValue({ links: [], tunnel: "off" });
  await renderScreen();

  expect(
    await screen.findByText(
      "No shared links. Turn on Share My Files when you share music.",
    ),
  ).toBeTruthy();
});
