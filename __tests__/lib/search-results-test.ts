import { mergePlaylists } from "@/lib/search-results";
import type { SharedPlaylist } from "@/lib/types/flow";
import type {
  BrowseProvider,
  EditorialPlaylistSummary,
  LibrarySearchPlaylist,
} from "@/lib/types/search";

const USER_ID = 7;

function discover(
  provider: BrowseProvider,
  id: string,
  name: string,
): EditorialPlaylistSummary {
  return {
    provider,
    id,
    name,
    description: null,
    trackCount: 25,
    artworkUrl: null,
    curator: provider === "deezer" ? "Deezer" : "Aurral",
  };
}

function own(id: string, name: string): LibrarySearchPlaylist {
  return { id, name, trackCount: 25, sourceFlowId: null, trackMatch: null };
}

function savedCopy(
  id: string,
  provider: string,
  externalId: string,
  ownerUserId = USER_ID,
): Pick<SharedPlaylist, "id" | "ownerUserId" | "importSource"> {
  return {
    id,
    ownerUserId,
    importSource: {
      provider,
      externalId,
      syncEnabled: true,
      syncIntervalHours: 24,
      keepRemovedTracks: false,
    },
  };
}

function merge(
  input: Partial<Parameters<typeof mergePlaylists>[0]> & { query: string },
) {
  return mergePlaylists({
    library: [],
    madeForYou: [],
    deezer: [],
    staticPlaylists: [],
    userId: USER_ID,
    ...input,
  }).map((result) =>
    result.kind === "library"
      ? `yours: ${result.playlist.name}`
      : `${result.playlist.provider}: ${result.playlist.name}`,
  );
}

describe("mergePlaylists", () => {
  it.each([
    ["the start of a name", "daily mix", "Daily Mix 1"],
    ["a name without its accents", "bjork radio", "Björk Radio"],
    [
      "a name without its leading article",
      "beatles radio",
      "The Beatles Radio",
    ],
    ["a name's words in any order", "cuts deep", "Deep Cuts"],
  ])("finds Discover's playlists by %s", (_case, query, name) => {
    expect(merge({ query, madeForYou: [discover("mix", "m1", name)] })).toEqual(
      [`mix: ${name}`],
    );
  });

  it("lists yours, then Made for You, then Deezer, each by how well it matches", () => {
    expect(
      merge({
        query: "radio",
        library: [own("p1", "Radio Edits")],
        madeForYou: [
          discover("discovery", "d1", "Deep Cuts"),
          discover("mix", "best-of", "Best of Radio Moscow"),
          discover("mix", "radio", "Radiohead Radio"),
        ],
        deezer: [
          discover("deezer", "11", "Talk Radio Classics"),
          discover("deezer", "12", "Radio Hits"),
        ],
      }),
    ).toEqual([
      "yours: Radio Edits",
      "mix: Radiohead Radio",
      "mix: Best of Radio Moscow",
      "deezer: Radio Hits",
      "deezer: Talk Radio Classics",
    ]);
  });

  it("lists a Deezer playlist in several of Discover's categories once", () => {
    const hits = discover("deezer", "11", "90s Hits");
    expect(merge({ query: "90s", deezer: [hits, hits] })).toEqual([
      "deezer: 90s Hits",
    ]);
  });

  it.each([
    ["Made for You", "mix", "aurral-mix"],
    ["Deezer", "deezer", "deezer-playlist"],
  ] as const)(
    "shows a saved %s playlist once, as your copy",
    (_case, provider, importProvider) => {
      const playlists = [
        discover(provider, "a1", "Daily Mix 1"),
        discover(provider, "a2", "Daily Mix 2"),
      ];
      expect(
        merge({
          query: "daily",
          library: [own("p9", "Daily Mix 1")],
          [provider === "deezer" ? "deezer" : "madeForYou"]: playlists,
          staticPlaylists: [savedCopy("p9", importProvider, "a1")],
        }),
      ).toEqual(["yours: Daily Mix 1", `${provider}: Daily Mix 2`]);
    },
  );

  it("keeps a Made for You whose saved copy didn't match, so it still shows once", () => {
    expect(
      merge({
        query: "daily",
        madeForYou: [discover("mix", "daily-1", "Daily Mix 1")],
        staticPlaylists: [savedCopy("p9", "aurral-mix", "daily-1")],
      }),
    ).toEqual(["mix: Daily Mix 1"]);
  });

  it("keeps your Made for You beside a copy someone else saved of theirs", () => {
    expect(
      merge({
        query: "new to you",
        library: [own("p4", "New to You")],
        madeForYou: [discover("discovery", "new-to-you", "New to You")],
        staticPlaylists: [
          savedCopy("p4", "aurral-discovery", "new-to-you", USER_ID + 1),
        ],
      }),
    ).toEqual(["yours: New to You", "discovery: New to You"]);
  });
});
