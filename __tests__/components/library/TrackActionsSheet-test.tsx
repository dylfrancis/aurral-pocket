// None unless a test grants some.
const mockPermissions = new Set<string>();
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => (permission: string) =>
    mockPermissions.has(permission),
}));

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  deleteLibraryTrack: jest.fn(),
  getCanonicalAlbumTracks: jest.fn(),
  getLibraryFavorites: jest.fn(),
  lookupLibraryAlbums: jest.fn(),
  getReleaseGroup: jest.fn(),
  getCanonicalAlbum: jest.fn(),
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useRouter: () => ({ push: mockPush }),
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  ...jest.requireActual("@/lib/offline/network"),
  useIsOffline: () => mockOffline,
}));

jest.mock("@/lib/player/player", () => ({
  ...jest.requireActual("@/lib/player/player"),
  removeLibraryTrackFromQueue: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/lib/offline/saved-library", () => ({
  ...jest.requireActual("@/lib/offline/saved-library"),
  removeSaved: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/lib/api/plugins", () => ({
  getPluginActions: jest.fn(),
  runPluginAction: jest.fn(),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  ...jest.requireActual("@/components/flow/AddToPlaylistSheet"),
  AddToPlaylistSheet: () => null,
}));

// Stands in for the share sheet, which has its own tests: this says what it
// was opened for.
jest.mock("@/components/share/ShareSheet", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    ShareSheet: ({ target }: any) =>
      target
        ? React.createElement(
            Text,
            { testID: "share-sheet" },
            JSON.stringify(target.refs),
          )
        : null,
  };
});

import { Alert, type AlertButton } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { ApiError, setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  deleteLibraryTrack,
  getCanonicalAlbum,
  getCanonicalAlbumTracks,
  getLibraryFavorites,
  getReleaseGroup,
  lookupLibraryAlbums,
} from "@/lib/api/library";
import { getPluginActions, runPluginAction } from "@/lib/api/plugins";
import {
  forgetSavedLibrary,
  removeSaved,
  saveAlbum,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { removeLibraryTrackFromQueue } from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";
import { discoverKeys, libraryKeys } from "@/lib/query-keys";
import type { Album, ReleaseGroupDetails, Track } from "@/lib/types/library";
import type { PluginAction } from "@/lib/types/plugins";
import { downloads } from "@/test-support/expo-file-system";

const mockDeleteLibraryTrack = deleteLibraryTrack as jest.Mock;
const mockRemoveFromQueue = removeLibraryTrackFromQueue as jest.Mock;
const mockRemoveSaved = removeSaved as jest.Mock;
const mockToast = Burnt.toast as jest.Mock;
const mockAlbumTracks = getCanonicalAlbumTracks as jest.Mock;
const mockFavorites = getLibraryFavorites as jest.Mock;
const mockGetPluginActions = getPluginActions as jest.Mock;
const mockLookupAlbums = lookupLibraryAlbums as jest.Mock;
const mockReleaseGroup = getReleaseGroup as jest.Mock;
const mockLibraryAlbum = getCanonicalAlbum as jest.Mock;
const mockRunPluginAction = runPluginAction as jest.Mock;

/** A Library song as search sends it: no identity key to favorite it by. */
const SEARCH_SONG: PlayerTrack = {
  id: "77",
  title: "Karma Police",
  artist: "Radiohead",
  album: "OK Computer",
  duration: 0,
  url: "http://server/api/library/stream/12/77?token=token",
  artwork: null,
  streamPath: "/library/stream/12/77",
  coverPath: null,
  trackMbid: null,
  artistMbid: null,
  albumMbid: null,
  favorite: null,
  albumRef: "12",
};

/** An album's track whose file is missing, so it has nothing to stream. */
const MISSING_TRACK: Track = {
  id: "76",
  mbid: "",
  trackName: "Airbag",
  title: "Airbag",
  trackNumber: 1,
  hasFile: false,
  size: 0,
  quality: null,
  streamPath: null,
};

const PLAYLIST_JOB: PlayerTrack = {
  ...SEARCH_SONG,
  id: "job-1",
  url: "http://server/api/playlists/stream/job-1?token=token",
  streamPath: "/playlists/stream/job-1",
  albumRef: null,
};

const NOTE_TRACKS: PluginAction = {
  pluginId: "eden",
  pluginName: "Eden",
  id: "track",
  label: "Note these tracks",
  target: "track",
};

const ALBUM = {
  albumTitle: "OK Computer",
  artistName: "Radiohead",
  coverPath: null,
  artworkUrl: null,
  albumMbid: null,
  artistMbid: null,
};

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissions.clear();
  mockOffline = false;
  // An album the Library doesn't list, unless a test says otherwise.
  mockLibraryAlbum.mockResolvedValue(null);
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  mockAlbumTracks.mockResolvedValue([
    { id: "76", identityKey: "song:airbag" },
    { id: "77", identityKey: "song:karma-police" },
  ]);
  mockFavorites.mockResolvedValue({
    artists: [],
    albums: [],
    tracks: [],
    playlistSongIds: [],
  });
  mockGetPluginActions.mockResolvedValue({
    actions: [NOTE_TRACKS],
    albumGroups: false,
  });
  mockRunPluginAction.mockResolvedValue("Noted");
});

afterEach(() => client.clear());

describe("TrackActionsSheet", () => {
  it("opens Track Info with the search song's library file details", async () => {
    mockAlbumTracks.mockResolvedValue([
      {
        id: "77",
        hasFile: true,
        quality: "FLAC",
        sampleRate: 44100,
        bitsPerSample: 16,
        durationMs: 263000,
        size: 31000000,
      },
    ]);
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ item: SEARCH_SONG, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );
    await fireEvent.press(await screen.findByText("Track Info"));
    expect(await screen.findByText("16-bit / 44.1 kHz")).toBeTruthy();
    for (const value of ["Radiohead", "OK Computer", "4:23", "FLAC", "31 MB"]) {
      expect(screen.getByText(value)).toBeTruthy();
    }
  });

  it.each([
    { bitsPerSample: 24, sampleRate: null, expected: "24-bit" },
    { bitsPerSample: 0, sampleRate: 96000, expected: "96 kHz" },
  ])(
    "shows $expected alone when only one quality field is known",
    async ({ bitsPerSample, sampleRate, expected }) => {
      const track = {
        ...MISSING_TRACK,
        hasFile: true,
        bitsPerSample,
        sampleRate,
      };
      await render(
        <QueryClientProvider client={client}>
          <TrackActionsSheet
            target={{ track, album: ALBUM }}
            onClose={jest.fn()}
          />
        </QueryClientProvider>,
      );
      await fireEvent.press(await screen.findByText("Track Info"));
      expect(await screen.findByText(expected)).toBeTruthy();
    },
  );

  it("shows a missing track offline without inventing file details", async () => {
    mockOffline = true;
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ track: MISSING_TRACK, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );
    await fireEvent.press(await screen.findByText("Track Info"));
    expect(await screen.findByText("OK Computer")).toBeTruthy();
    expect(screen.queryByText("Quality")).toBeNull();
    expect(screen.queryByText("File size")).toBeNull();
    expect(screen.queryByText("Duration")).toBeNull();
  });

  it("offers a Library song's favorite from its album when the song carries no key", async () => {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ item: SEARCH_SONG, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Add to Favorites")).toBeTruthy();
    expect(mockAlbumTracks).toHaveBeenCalledWith("12");
  });

  it("names a listed song's favorite action from the favorites read, not the list's stale copy", async () => {
    mockFavorites.mockResolvedValue({
      artists: [],
      albums: [],
      tracks: [{ identityKey: "song:karma-police" }],
      playlistSongIds: [],
    });
    const listedTrack: Track = {
      ...MISSING_TRACK,
      id: "77",
      trackName: "Karma Police",
      title: "Karma Police",
      identityKey: "song:karma-police",
      // Starred since this list was read.
      userFavorite: false,
    };

    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ track: listedTrack, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Remove from Favorites")).toBeTruthy();
  });

  it.each([
    {
      source: "an album's track with no file, by its Library id",
      target: { track: MISSING_TRACK, album: ALBUM },
      trackId: "76",
    },
    {
      source: "a Library song, by its stream's track",
      target: { item: SEARCH_SONG, album: ALBUM },
      trackId: "77",
    },
  ])("runs a plugin's track action on $source", async ({ target, trackId }) => {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet target={target} onClose={jest.fn()} />
      </QueryClientProvider>,
    );

    await fireEvent.press(await screen.findByText("Note these tracks"));

    expect(mockRunPluginAction).toHaveBeenCalledWith(NOTE_TRACKS, {
      trackIds: [trackId],
    });
  });

  it("offers no plugin track actions for a playlist's own track", async () => {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ item: PLAYLIST_JOB, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Play Next")).toBeTruthy();
    expect(screen.queryByText("Note these tracks")).toBeNull();
  });
});

describe("Share", () => {
  it("opens the share sheet once this one closes, with the song's Library ids", async () => {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ item: SEARCH_SONG, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );

    await fireEvent.press(await screen.findByText("Share…"));

    const refs = JSON.parse(
      (await screen.findByTestId("share-sheet")).props.children,
    );
    expect(refs).toEqual({
      kind: "track",
      libraryTrackId: "77",
      libraryAlbumId: "12",
      title: "Karma Police",
      artistName: "Radiohead",
      albumTitle: "OK Computer",
    });
  });

  it("offers none offline, since the server makes the link", async () => {
    mockOffline = true;
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={{ item: SEARCH_SONG, album: ALBUM }}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Play Next")).toBeTruthy();
    expect(screen.queryByText("Share…")).toBeNull();
  });
});

describe("Go to Album and Go to Artist", () => {
  const SONGS_LIST_ALBUM = {
    ...ALBUM,
    albumRef: "12",
    albumMbid: "rg-ok-computer",
    artistMbid: "mb-radiohead",
    artistId: "4",
  };

  /**
   * A catalog song on a compilation, credited to its own artist. Only its
   * context knows the album, by release group.
   */
  const CATALOG_CLIP: PlayerTrack = {
    ...SEARCH_SONG,
    id: "preview:rec-1",
    album: "Pure Moods",
    url: "http://server/api/deezer/preview?token=token",
    streamPath: null,
    albumRef: null,
    artistMbid: "mb-radiohead",
    isPreview: true,
  };
  const CATALOG_CONTEXT = {
    ...ALBUM,
    albumTitle: "Pure Moods",
    albumMbid: "rg-pure-moods",
  };
  const PURE_MOODS: ReleaseGroupDetails = {
    id: "rg-pure-moods",
    title: "Pure Moods",
    "primary-type": "Album",
    "secondary-types": ["Compilation"],
    "first-release-date": "1994-01-01",
    "artist-credit": [
      {
        name: "Various Artists",
        artist: { id: "mb-various", name: "Various Artists" },
      },
    ],
  };
  const IN_LIBRARY = {
    "rg-pure-moods": {
      libraryAlbumId: "31",
      libraryArtistId: "9",
      status: "available",
      ownedTrackMbids: [],
    },
  };
  /** The release page as the group's own details describe it. */
  const PURE_MOODS_RELEASE = {
    pathname: "/release/[mbid]",
    params: expect.objectContaining({
      mbid: "rg-pure-moods",
      title: "Pure Moods",
      artistName: "Various Artists",
      artistMbid: "mb-various",
      primaryType: "Album",
      secondaryTypes: "Compilation",
      releaseDate: "1994-01-01",
    }),
  };

  async function renderSheet(
    target: Parameters<typeof TrackActionsSheet>[0]["target"],
  ) {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet target={target} onClose={jest.fn()} />
      </QueryClientProvider>,
    );
  }

  it.each([
    {
      opens: "a Library song's album page, which reads its own artist",
      album: SONGS_LIST_ALBUM,
      action: "Go to Album",
      href: {
        pathname: "/album/[ref]",
        params: {
          ref: "12",
          title: "OK Computer",
          artistMbid: "mb-radiohead",
          albumMbid: "rg-ok-computer",
          coverUrl: "",
        },
      },
    },
    {
      opens: "a Library song's artist page",
      album: SONGS_LIST_ALBUM,
      action: "Go to Artist",
      href: {
        pathname: "/artist/[mbid]",
        params: { mbid: "mb-radiohead", name: "Radiohead" },
      },
    },
    {
      opens: "an untagged artist's page by its Library id",
      album: { ...SONGS_LIST_ALBUM, artistMbid: null },
      action: "Go to Artist",
      href: {
        pathname: "/artist/[mbid]",
        params: { mbid: "4", name: "Radiohead" },
      },
    },
  ])(
    "opens $opens, with nothing to look up",
    async ({ album, action, href }) => {
      await renderSheet({ track: MISSING_TRACK, album });

      await fireEvent.press(screen.getByRole("button", { name: action }));

      expect(mockPush).toHaveBeenCalledWith(href);
      expect(mockLookupAlbums).not.toHaveBeenCalled();
      expect(mockReleaseGroup).not.toHaveBeenCalled();
    },
  );

  describe("for a Library song search names no artist for", () => {
    const OK_COMPUTER_RECORD: Album = {
      id: "12",
      canonicalId: "12",
      artistId: "4",
      artistName: "Radiohead",
      mbid: "rg-ok-computer",
      albumName: "OK Computer",
      title: "OK Computer",
      releaseDate: null,
      monitored: false,
      statistics: {
        trackCount: 12,
        trackFileCount: 12,
        sizeOnDisk: 0,
        percentOfTracks: 100,
      },
    };

    it("opens the album's artist by Library id, from the album's record", async () => {
      mockLibraryAlbum.mockResolvedValue(OK_COMPUTER_RECORD);
      await renderSheet({ item: SEARCH_SONG, album: ALBUM });

      await fireEvent.press(
        await screen.findByRole("button", { name: "Go to Artist" }),
      );

      expect(mockLibraryAlbum).toHaveBeenCalledWith("12");
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/artist/[mbid]",
        params: { mbid: "4", name: "Radiohead" },
      });
    });

    it("offers none for a song credited to another artist than the album's", async () => {
      mockLibraryAlbum.mockResolvedValue({
        ...OK_COMPUTER_RECORD,
        artistName: "Various Artists",
      });
      await renderSheet({ item: SEARCH_SONG, album: ALBUM });

      await waitFor(() => expect(mockLibraryAlbum).toHaveBeenCalledWith("12"));
      await act(async () => {});

      expect(screen.queryByRole("button", { name: "Go to Artist" })).toBeNull();
      expect(screen.getByRole("button", { name: "Go to Album" })).toBeTruthy();
    });
  });

  it("holds a catalog song's Go to Album until the lookup and the album's details both answer", async () => {
    let answerLookup: (value: object) => void = () => {};
    let answerDetails: (value: ReleaseGroupDetails) => void = () => {};
    mockLookupAlbums.mockReturnValue(
      new Promise((resolve) => {
        answerLookup = resolve;
      }),
    );
    mockReleaseGroup.mockReturnValue(
      new Promise((resolve) => {
        answerDetails = resolve;
      }),
    );
    await renderSheet({
      item: CATALOG_CLIP,
      album: CATALOG_CONTEXT,
    });

    expect(screen.getByRole("button", { name: "Go to Album" })).toBeDisabled();
    expect(mockLookupAlbums).toHaveBeenCalledWith(["rg-pure-moods"]);
    expect(mockReleaseGroup).toHaveBeenCalledWith("rg-pure-moods");

    await act(async () => answerLookup({}));
    expect(screen.getByRole("button", { name: "Go to Album" })).toBeDisabled();

    await act(async () => answerDetails(PURE_MOODS));
    await fireEvent.press(screen.getByRole("button", { name: "Go to Album" }));

    expect(mockPush).toHaveBeenCalledWith(PURE_MOODS_RELEASE);
  });

  it.each([
    {
      when: "the Library has it, under the album's own artist",
      lookup: () => Promise.resolve(IN_LIBRARY),
      details: () => Promise.resolve(PURE_MOODS),
      href: {
        pathname: "/album/[ref]",
        params: expect.objectContaining({
          ref: "31",
          albumMbid: "rg-pure-moods",
          artistName: "Various Artists",
          artistMbid: "mb-various",
        }),
      },
    },
    {
      when: "the Library has it and the metadata server doesn't answer",
      lookup: () => Promise.resolve(IN_LIBRARY),
      details: () => Promise.reject(new Error("Metadata unavailable")),
      // The album's page then reads its artist from its record.
      href: {
        pathname: "/album/[ref]",
        params: expect.objectContaining({ ref: "31", artistName: "" }),
      },
    },
    {
      when: "the Library doesn't have it",
      lookup: () => Promise.resolve({}),
      details: () => Promise.resolve(PURE_MOODS),
      href: PURE_MOODS_RELEASE,
    },
    {
      when: "the lookup fails",
      lookup: () => Promise.reject(new Error("offline")),
      details: () => Promise.resolve(PURE_MOODS),
      href: PURE_MOODS_RELEASE,
    },
    {
      when: "neither the Library nor the metadata server knows it",
      lookup: () => Promise.resolve({}),
      details: () => Promise.reject(new Error("Metadata unavailable")),
      href: {
        pathname: "/release/[mbid]",
        params: expect.objectContaining({
          mbid: "rg-pure-moods",
          title: "Pure Moods",
          artistName: "Radiohead",
          artistMbid: "mb-radiohead",
        }),
      },
    },
  ])(
    "opens a catalog song's album when $when",
    async ({ lookup, details, href }) => {
      mockLookupAlbums.mockImplementation(lookup);
      mockReleaseGroup.mockImplementation(details);
      await renderSheet({
        item: CATALOG_CLIP,
        album: CATALOG_CONTEXT,
      });

      const goToAlbum = await screen.findByRole("button", {
        name: "Go to Album",
      });
      await waitFor(() => expect(goToAlbum).toBeEnabled());
      await fireEvent.press(goToAlbum);

      expect(mockPush).toHaveBeenCalledWith(href);
    },
  );

  describe("offline", () => {
    const OK_COMPUTER_ROUTE = {
      title: "OK Computer",
      artistName: "Radiohead",
      artistMbid: "mb-radiohead",
      albumMbid: "rg-ok-computer",
      coverUrl: "",
      libraryAlbumId: "12",
      artistId: "4",
    };
    /** The album page as the Offline tab opens a saved album. */
    const SAVED_PAGE = {
      pathname: "/album/[ref]",
      params: { ref: "12", ...OK_COMPUTER_ROUTE },
    };
    const KARMA_POLICE: Track = {
      ...MISSING_TRACK,
      id: "77",
      trackName: "Karma Police",
      title: "Karma Police",
      hasFile: true,
      size: 1_000,
      quality: "FLAC",
      streamPath: "/library/stream/12/77",
    };

    async function settle() {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    async function saveOkComputer({ finished }: { finished: boolean }) {
      saveAlbum({
        ref: "12",
        route: OK_COMPUTER_ROUTE,
        tracks: [KARMA_POLICE],
      });
      await settle();
      if (!finished) return;
      // Android saves one file at a time, so each lands before the next.
      while (downloads.length > 0) {
        downloads.shift()!.finish(1_000);
        await settle();
      }
    }

    // The saves download with the session's token.
    beforeEach(() => {
      setBaseUrl("https://music.example");
      setAuthToken("session-token");
      setSavedLibraryUser(1);
    });

    // The sheet is still up, and follows the saves as they go.
    afterEach(async () => {
      await act(async () => {
        await forgetSavedLibrary();
        await setSavedLibraryUser(null);
      });
      setAuthToken(null);
      setBaseUrl("");
    });

    it.each([
      {
        song: "a Library song's album",
        target: { track: MISSING_TRACK, album: SONGS_LIST_ALBUM },
      },
      {
        song: "a playlist song's album, by its release group",
        target: {
          item: { ...PLAYLIST_JOB, albumMbid: "rg-ok-computer" },
          album: ALBUM,
        },
      },
    ])("opens $song when it's saved on the phone", async ({ target }) => {
      await saveOkComputer({ finished: true });
      mockOffline = true;
      await renderSheet(target);

      await fireEvent.press(
        screen.getByRole("button", { name: "Go to Album" }),
      );

      expect(mockPush).toHaveBeenCalledWith(SAVED_PAGE);
      expect(mockLookupAlbums).not.toHaveBeenCalled();
    });

    it("opens a playlist song's saved edition past one whose save didn't finish", async () => {
      saveAlbum({
        ref: "40",
        route: { ...OK_COMPUTER_ROUTE, title: "OKNOTOK", libraryAlbumId: "40" },
        tracks: [
          { ...KARMA_POLICE, id: "401", streamPath: "/library/stream/40/401" },
        ],
      });
      await settle();
      const failed = downloads.findIndex((download) =>
        download.destination.includes("401"),
      );
      downloads.splice(failed, 1)[0].fail("HTTP 404");
      await saveOkComputer({ finished: true });
      mockOffline = true;
      await renderSheet({
        item: { ...PLAYLIST_JOB, albumMbid: "rg-ok-computer" },
        album: ALBUM,
      });

      await fireEvent.press(
        screen.getByRole("button", { name: "Go to Album" }),
      );

      expect(mockPush).toHaveBeenCalledWith(SAVED_PAGE);
    });

    it.each([
      {
        song: "a song",
        album: SONGS_LIST_ALBUM,
        params: { mbid: "mb-radiohead", name: "Radiohead" },
      },
      {
        song: "a song search names no artist for, by its saved album",
        album: { ...ALBUM, albumRef: "12" },
        params: { mbid: "mb-radiohead", name: "Radiohead" },
      },
    ])(
      "opens the artist of $song when the phone has their music",
      async ({ album, params }) => {
        await saveOkComputer({ finished: true });
        mockOffline = true;
        await renderSheet({ track: MISSING_TRACK, album });

        await fireEvent.press(
          screen.getByRole("button", { name: "Go to Artist" }),
        );

        expect(mockPush).toHaveBeenCalledWith({
          pathname: "/artist/[mbid]",
          params,
        });
      },
    );

    it("offers no artist for a compilation's song with none of its own", async () => {
      await saveOkComputer({ finished: true });
      mockOffline = true;
      await renderSheet({
        item: { ...SEARCH_SONG, artist: "Portishead", artistMbid: null },
        album: ALBUM,
      });

      expect(screen.queryByRole("button", { name: "Go to Artist" })).toBeNull();
    });

    it("offers no album while its save is still under way", async () => {
      await saveOkComputer({ finished: false });
      mockOffline = true;
      await renderSheet({ track: MISSING_TRACK, album: SONGS_LIST_ALBUM });

      expect(screen.queryByRole("button", { name: "Go to Album" })).toBeNull();
    });
  });

  it.each([
    {
      leaves: "Go to Album on the album's own page",
      options: { showAlbum: false },
      offline: false,
      shown: ["Go to Artist"],
    },
    {
      leaves: "Go to Artist on the artist's own pages",
      options: { showArtist: false },
      offline: false,
      shown: ["Go to Album"],
    },
    {
      leaves: "both offline, with nothing saved",
      options: {},
      offline: true,
      shown: [] as string[],
    },
  ])("leaves out $leaves", async ({ options, offline, shown }) => {
    mockOffline = offline;
    await renderSheet({
      track: MISSING_TRACK,
      album: SONGS_LIST_ALBUM,
      ...options,
    });

    for (const action of ["Go to Album", "Go to Artist"]) {
      expect(!!screen.queryByRole("button", { name: action })).toBe(
        shown.includes(action),
      );
    }
  });
});

describe("Delete from Library", () => {
  /** An album's song that Aurral downloaded itself. */
  const DOWNLOADED: Track = {
    id: "77",
    mbid: "",
    trackName: "Karma Police",
    title: "Karma Police",
    trackNumber: 6,
    hasFile: true,
    size: 0,
    quality: "FLAC",
    streamPath: "/library/stream/12/77",
    sources: ["aurral"],
  };

  async function renderSheet(
    target: Parameters<typeof TrackActionsSheet>[0]["target"],
    onDeleted = jest.fn(),
  ) {
    await render(
      <QueryClientProvider client={client}>
        <TrackActionsSheet
          target={target}
          onClose={jest.fn()}
          onDeleted={onDeleted}
        />
      </QueryClientProvider>,
    );
    return onDeleted;
  }

  /** Holds the confirmation open, and hands back its Delete button. */
  function holdConfirmation() {
    let confirm: AlertButton | undefined;
    jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) => {
        confirm = buttons?.find((button) => button.style === "destructive");
      });
    return () => confirm?.onPress?.();
  }

  afterEach(() => jest.restoreAllMocks());

  it.each([
    {
      song: "an album's song Aurral downloaded",
      target: { track: DOWNLOADED, album: ALBUM },
      permissions: ["deleteTrack"],
      offered: true,
    },
    {
      // The server takes either permission, as the web does.
      song: "a downloaded song, to someone who may delete albums",
      target: { track: DOWNLOADED, album: ALBUM },
      permissions: ["deleteAlbum"],
      offered: true,
    },
    {
      song: "a downloaded song, to someone who may delete neither",
      target: { track: DOWNLOADED, album: ALBUM },
      permissions: [],
      offered: false,
    },
    {
      // Aurral refuses it with a 409 and keeps the file.
      song: "a song only in a read-only folder",
      target: {
        track: { ...DOWNLOADED, sources: ["readonly" as const] },
        album: ALBUM,
      },
      permissions: ["deleteTrack"],
      offered: false,
    },
    {
      song: "a search song its album says Aurral downloaded",
      target: { item: SEARCH_SONG, album: ALBUM },
      permissions: ["deleteTrack"],
      offered: true,
    },
  ])(
    "offers it for $song: $offered",
    async ({ target, permissions, offered }) => {
      permissions.forEach((permission) => mockPermissions.add(permission));
      mockAlbumTracks.mockResolvedValue([DOWNLOADED]);
      await renderSheet(target);

      if (offered) {
        expect(await screen.findByText("Delete from Library")).toBeTruthy();
      } else {
        expect(await screen.findByText("Share…")).toBeTruthy();
        expect(screen.queryByText("Delete from Library")).toBeNull();
      }
    },
  );

  it("deletes the song once confirmed, and takes it out of the queue, off the phone and out of the lists", async () => {
    mockPermissions.add("deleteTrack");
    mockDeleteLibraryTrack.mockResolvedValue({ success: true });
    client.setQueryData(libraryKeys.tracks("12"), [DOWNLOADED]);
    client.setQueryData(discoverKeys.trending(), { songs: null });
    const confirm = holdConfirmation();
    const onDeleted = await renderSheet({ track: DOWNLOADED, album: ALBUM });

    await fireEvent.press(screen.getByText("Delete from Library"));

    expect(Alert.alert).toHaveBeenCalledWith(
      "Delete “Karma Police” from Library?",
      "Its file is deleted, and Aurral won't download it again.",
      expect.any(Array),
    );
    expect(mockDeleteLibraryTrack).not.toHaveBeenCalled();

    await act(async () => confirm());

    expect(mockDeleteLibraryTrack).toHaveBeenCalledWith("77");
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Deleted Karma Police" }),
    );
    expect(mockRemoveFromQueue).toHaveBeenCalledWith("77");
    expect(mockRemoveSaved).toHaveBeenCalledWith("song", "77");
    expect(client.getQueryState(libraryKeys.tracks("12"))?.isInvalidated).toBe(
      true,
    );
    // The charts stop offering it as the Library's.
    expect(client.getQueryState(discoverKeys.trending())?.isInvalidated).toBe(
      true,
    );
    expect(onDeleted).toHaveBeenCalled();
  });

  it("says why when Aurral refuses, and leaves the queue alone", async () => {
    mockPermissions.add("deleteTrack");
    const refusal =
      "This file is in a read-only folder, so Aurral did not delete it. Remove it from the folder yourself.";
    mockDeleteLibraryTrack.mockRejectedValue(new ApiError(409, refusal));
    const confirm = holdConfirmation();
    const onDeleted = await renderSheet({ track: DOWNLOADED, album: ALBUM });

    await fireEvent.press(screen.getByText("Delete from Library"));
    await act(async () => confirm());

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Couldn't delete Karma Police",
        message: refusal,
        preset: "error",
      }),
    );
    expect(mockRemoveFromQueue).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
