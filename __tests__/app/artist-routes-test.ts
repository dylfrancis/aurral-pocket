import { routesIn, tabGroups } from "@/test-support/tab-routes";

// The artist page opens these by bare path, which Expo Router resolves inside
// the current tab. A tab without one sends the push to another tab's stack.
const ARTIST_PAGE_TARGETS = [
  "artist/albums.tsx",
  "artist/releases.tsx",
  "artist/top-tracks.tsx",
  "artist/songs.tsx",
  "artist/saved-songs.tsx",
  "artist/favorites.tsx",
  "album/[ref].tsx",
  "release/[mbid].tsx",
];

const groupsWithArtistPage = tabGroups().filter((group) =>
  routesIn(group).includes("artist/[mbid].tsx"),
);

it("finds the tabs that show an artist page", () => {
  expect(groupsWithArtistPage.length).toBeGreaterThan(1);
});

it.each(groupsWithArtistPage)(
  "%s has every screen its artist page opens",
  (group) => {
    const routes = routesIn(group);
    const missing = ARTIST_PAGE_TARGETS.filter(
      (route) => !routes.includes(route),
    );
    expect(missing).toEqual([]);
  },
);
