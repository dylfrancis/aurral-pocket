let mockSessionExpired = false;
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    sessionExpired: mockSessionExpired,
    accountSuspended: false,
  }),
}));
jest.mock("@/lib/api/search", () => ({ resolveStreamingLink: jest.fn() }));
jest.mock("@/lib/api/library", () => ({ lookupLibraryAlbums: jest.fn() }));

// The match sheet has its own suite; this stand-in shows what it was handed.
jest.mock("@/components/shazam/ShazamMatchResult", () => {
  const { Pressable, Text } = require("react-native");
  return {
    ShazamMatchResult: ({
      match,
      linkCaption,
      onViewArtist,
    }: {
      match: { title: string; artist: string };
      linkCaption: string;
      onViewArtist: (mbid: string, name: string) => void;
    }) => (
      <>
        <Text>{`${linkCaption}: ${match.title} by ${match.artist}`}</Text>
        <Pressable onPress={() => onViewArtist("weeknd", match.artist)}>
          <Text>View artist</Text>
        </Pressable>
      </>
    ),
  };
});

import React, { useEffect } from "react";
import { Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams, useRouter } from "expo-router";
import {
  act,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from "expo-router/testing-library";
import { StreamingLinkSheet } from "@/components/links/StreamingLinkSheet";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { ApiError } from "@/lib/api/client";
import { lookupLibraryAlbums } from "@/lib/api/library";
import { resolveStreamingLink } from "@/lib/api/search";
import { receiveLink } from "@/lib/link-inbox";
import type { StreamingLink } from "@/lib/types/search";

const mockResolve = resolveStreamingLink as jest.Mock;
const mockLookupAlbums = lookupLibraryAlbums as jest.Mock;

const SPOTIFY_ALBUM = "https://open.spotify.com/album/2nLOHgzXzwFEpl62zAgCEC";
const SPOTIFY_SONG = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b";

const AFTER_HOURS: StreamingLink = {
  kind: "album",
  artist: { name: "The Weeknd", mbid: "weeknd" },
  album: { title: "After Hours", mbid: "rg-after-hours" },
  track: null,
  source: "spotify",
};

const PlainStack = () => <Stack screenOptions={{ headerShown: false }} />;

function Page({ name }: { name: string }) {
  const params = useLocalSearchParams();
  return <Text>{`${name} ${JSON.stringify(params)}`}</Text>;
}

/** A page with a sheet of its own already up, as a long-press leaves one. */
function PageWithSheet() {
  const sheet = useSheet();
  const { present } = sheet;
  useEffect(() => present(), [present]);
  return (
    <AppSheet sheet={sheet}>
      <Text>Album actions</Text>
    </AppSheet>
  );
}

function OpenSettings() {
  const router = useRouter();
  useEffect(() => router.push("/(app)/(settings)/settings"), [router]);
  return <Text>Library home</Text>;
}

function tabRoutes(group: string, home: () => React.ReactNode) {
  return {
    [`(app)/(tabs)/${group}/_layout`]: PlainStack,
    [`(app)/(tabs)/${group}/index`]: home,
    [`(app)/(tabs)/${group}/album/[ref]`]: () => <Page name="Album" />,
    [`(app)/(tabs)/${group}/artist/[mbid]`]: () => <Page name="Artist" />,
    [`(app)/(tabs)/${group}/release/[mbid]`]: () => <Page name="Release" />,
  };
}

function openApp(
  initialUrl: string,
  homes: { discover?: () => React.ReactNode; library?: () => React.ReactNode },
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: Record<string, () => React.ReactNode> = {
    "(app)/_layout": () => (
      <>
        <PlainStack />
        <StreamingLinkSheet />
      </>
    ),
    "(app)/(tabs)/_layout": PlainStack,
    ...tabRoutes(
      "(discover)",
      homes.discover ?? (() => <Text>Discover home</Text>),
    ),
    ...tabRoutes(
      "(library)",
      homes.library ?? (() => <Text>Library home</Text>),
    ),
    "(app)/(tabs)/(search)/_layout": PlainStack,
    "(app)/(tabs)/(search)/index": () => <Text>Search home</Text>,
    "(app)/(tabs)/(search)/results": () => <Page name="Results" />,
    "(app)/(settings)/_layout": PlainStack,
    "(app)/(settings)/settings/index": () => <Text>Settings</Text>,
  };
  // As Metro orders them, so fallbacks match the app's.
  const sorted = Object.fromEntries(
    Object.keys(routes)
      .sort()
      .map((key) => [key, routes[key]]),
  );
  return renderRouter(sorted, {
    initialUrl,
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

beforeEach(() => {
  mockResolve.mockReset();
  mockLookupAlbums.mockReset().mockResolvedValue({});
});

it("opens an album's page in the tab that is showing", async () => {
  mockResolve.mockResolvedValue(AFTER_HOURS);
  mockLookupAlbums.mockResolvedValue({
    "rg-after-hours": {
      status: "available",
      libraryAlbumId: "4",
      libraryArtistId: "7",
    },
  });
  const app = await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () => receiveLink(SPOTIFY_ALBUM));

  await waitFor(() => expect(screen.getByText(/^Album /)).toBeTruthy());
  expect(screen.getByText(/^Album /).props.children).toContain('"ref":"4"');
  expect(app.getSegments()).toContain("(discover)");
  expect(mockResolve).toHaveBeenCalledWith(SPOTIFY_ALBUM);
  expect(screen.queryByText("Looking it up on Aurral…")).toBeNull();
});

it("opens a link that came while signed out once the app's screens are up", async () => {
  mockResolve.mockResolvedValue({
    kind: "artist",
    artist: { name: "Radiohead", mbid: "radiohead" },
    album: null,
    track: null,
    source: "spotify",
  });
  receiveLink("https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb");

  const app = await openApp("/(app)/(tabs)/(library)", {});

  await waitFor(() =>
    expect(
      screen.getByText('Artist {"mbid":"radiohead","name":"Radiohead"}'),
    ).toBeTruthy(),
  );
  expect(app.getSegments()).toContain("(library)");
});

it("waits for the session-expired prompt to go before opening a link", async () => {
  mockResolve.mockResolvedValue(AFTER_HOURS);
  mockSessionExpired = true;
  const app = await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () => receiveLink(SPOTIFY_ALBUM));
  // renderRouter runs on Jest's fake timers.
  await act(async () => jest.advanceTimersByTime(1000));
  expect(mockResolve).not.toHaveBeenCalled();

  mockSessionExpired = false;
  // Any navigation renders the sheet again, as the prompt closing does.
  await act(async () => router.setParams({ signedIn: "1" }));
  await waitFor(() => expect(screen.getByText(/^Release /)).toBeTruthy());
  expect(app.getSegments()).toContain("(discover)");
});

it("searches for an album Aurral found no MusicBrainz match for", async () => {
  mockResolve.mockResolvedValue({
    ...AFTER_HOURS,
    album: { title: "After Hours", mbid: null },
  });
  await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () => receiveLink(SPOTIFY_ALBUM));

  await waitFor(() =>
    expect(
      screen.getByText(
        'Results {"q":"After Hours The Weeknd","filter":"albums"}',
      ),
    ).toBeTruthy(),
  );
});

it("says why Aurral refused a link, and stays put", async () => {
  mockResolve.mockRejectedValue(
    new ApiError(400, "Enter a Spotify … link", {
      error: "Failed to resolve link",
      message: "Enter a Spotify … link",
      code: "LINK_UNSUPPORTED",
    }),
  );
  const app = await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () =>
    receiveLink("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"),
  );

  expect(
    await screen.findByText(
      "It opens albums, songs and artists, not playlists or other pages.",
    ),
  ).toBeTruthy();
  await fireEvent.press(screen.getByText("Close"));
  expect(screen.queryByText("Aurral can't open this link")).toBeNull();
  expect(app.getPathname()).toBe("/");
});

it("closes Settings first, then opens the page in the tab under it", async () => {
  mockResolve.mockResolvedValue(AFTER_HOURS);
  const app = await openApp("/(app)/(tabs)/(library)", {
    library: OpenSettings,
  });
  await waitFor(() => expect(app.getSegments()).toContain("(settings)"));

  await act(async () => receiveLink(SPOTIFY_ALBUM));

  await waitFor(() => expect(screen.getByText(/^Release /)).toBeTruthy(), {
    timeout: 2000,
  });
  expect(app.getSegments()).toContain("(library)");
  expect(app.getSegments()).not.toContain("(settings)");
});

it("closes a sheet left open on the page before showing the link", async () => {
  let answer!: (link: StreamingLink) => void;
  mockResolve.mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await openApp("/(app)/(tabs)/(discover)", { discover: PageWithSheet });
  expect(screen.getByText("Album actions")).toBeTruthy();

  await act(async () => receiveLink(SPOTIFY_ALBUM));

  expect(await screen.findByText("Looking it up on Aurral…")).toBeTruthy();
  expect(screen.queryByText("Album actions")).toBeNull();
  await act(async () => answer(AFTER_HOURS));
  await waitFor(() => expect(screen.getByText(/^Release /)).toBeTruthy());
});

it("opens nothing once the sheet is closed while a slow link is looked up", async () => {
  let answer!: (link: StreamingLink) => void;
  mockResolve.mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const app = await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () => receiveLink(SPOTIFY_ALBUM));
  await fireEvent.press(await screen.findByText("Cancel"));
  await act(async () => answer(AFTER_HOURS));

  expect(screen.queryByText(/^Release /)).toBeNull();
  expect(app.getPathname()).toBe("/");
});

it("shows a song as Shazam's match does, and opens its artist in the tab", async () => {
  mockResolve.mockResolvedValue({
    kind: "track",
    artist: { name: "The Weeknd", mbid: "weeknd" },
    album: { title: "After Hours", mbid: "rg-after-hours" },
    track: { title: "Blinding Lights", mbid: "rec-blinding" },
    source: "spotify",
  });
  const app = await openApp("/(app)/(tabs)/(discover)", {});

  await act(async () => receiveLink(SPOTIFY_SONG));

  expect(
    await screen.findByText("Spotify Link: Blinding Lights by The Weeknd"),
  ).toBeTruthy();
  await fireEvent.press(screen.getByText("View artist"));
  await waitFor(() =>
    expect(
      screen.getByText('Artist {"mbid":"weeknd","name":"The Weeknd"}'),
    ).toBeTruthy(),
  );
  expect(app.getSegments()).toContain("(discover)");
});
