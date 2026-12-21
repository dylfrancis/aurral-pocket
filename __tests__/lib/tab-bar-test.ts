import {
  libraryRowTabs,
  normalizeTabBar,
  searchIndex,
  shownTabs,
  withEditedTabs,
  type TabBarEntry,
  type TabId,
} from "@/lib/tab-bar";
import type { Permission } from "@/lib/types/auth";

/** A stored bar: the ids that are on, in order, then the ones that are off. */
const bar = (on: TabId[], off: TabId[]): TabBarEntry[] => [
  ...on.map((id) => ({ id, enabled: true })),
  ...off.map((id) => ({ id, enabled: false })),
];

const granting =
  (...granted: Permission[]) =>
  (permission: Permission) =>
    granted.includes(permission);
const everything = () => true;
const nothing = granting();

describe("normalizeTabBar", () => {
  it("starts from the default bar when nothing is stored", () => {
    expect(normalizeTabBar(null)).toEqual(
      bar(
        ["discover", "library", "flow", "activity"],
        ["favorites", "playlists", "recent", "offline"],
      ),
    );
  });

  it("keeps a stored order, dropping what it can't read and keeping Library on", () => {
    const stored = [
      { id: "favorites", enabled: true },
      { id: "radio", enabled: true },
      "discover",
      { id: "library", enabled: false },
      { id: "favorites", enabled: false },
      { id: "discover", enabled: "yes" },
      { id: "flow", enabled: false },
      { id: "activity", enabled: true },
      { id: "playlists", enabled: false },
      { id: "recent", enabled: false },
      { id: "offline", enabled: true },
    ];

    expect(normalizeTabBar(stored)).toEqual([
      { id: "favorites", enabled: true },
      { id: "library", enabled: true },
      { id: "discover", enabled: false },
      { id: "flow", enabled: false },
      { id: "activity", enabled: true },
      { id: "playlists", enabled: false },
      { id: "recent", enabled: false },
      { id: "offline", enabled: true },
    ]);
  });

  it("adds a tab saved before it existed after its neighbor, turned off", () => {
    const stored = bar(
      ["favorites", "library", "activity"],
      ["discover", "flow", "playlists", "offline"],
    );

    expect(normalizeTabBar(stored).map((entry) => entry.id)).toEqual([
      "favorites",
      "library",
      "activity",
      "discover",
      "flow",
      "playlists",
      "recent",
      "offline",
    ]);
    expect(normalizeTabBar(stored)[6]).toEqual({
      id: "recent",
      enabled: false,
    });
  });
});

describe("shownTabs", () => {
  it("shows Flows with accessFlows and Playlists with accessPlaylists", () => {
    const entries = bar(
      ["playlists", "discover", "library", "flow"],
      ["activity", "favorites", "recent", "offline"],
    );

    expect(shownTabs(entries, everything)).toEqual([
      "playlists",
      "discover",
      "library",
      "flow",
    ]);
    expect(shownTabs(entries, granting("accessFlows"))).toEqual([
      "discover",
      "library",
      "flow",
    ]);
    expect(shownTabs(entries, granting("accessPlaylists"))).toEqual([
      "playlists",
      "discover",
      "library",
    ]);
    expect(shownTabs(entries, nothing)).toEqual(["discover", "library"]);
  });

  it("shows no more than four beside Search, whatever is stored", () => {
    const entries = bar(
      ["discover", "library", "flow", "activity", "favorites", "offline"],
      ["playlists", "recent"],
    );

    expect(shownTabs(entries, everything)).toEqual([
      "discover",
      "library",
      "flow",
      "activity",
    ]);
  });

  it("keeps Library when Flows comes back to a bar saved without it", () => {
    // Saved without Flows access: four on beside Flows, which kept its switch.
    const entries = bar(
      ["discover", "flow", "activity", "favorites", "library"],
      ["playlists", "recent", "offline"],
    );

    expect(shownTabs(entries, granting("accessPlaylists"))).toEqual([
      "discover",
      "activity",
      "favorites",
      "library",
    ]);
    expect(shownTabs(entries, granting("accessFlows"))).toEqual([
      "discover",
      "flow",
      "activity",
      "library",
    ]);
  });
});

it.each([
  [true, 4, 4],
  [true, 1, 1],
  [false, 4, 2],
  [false, 3, 2],
  [false, 1, 1],
])(
  "puts Search where the platform does (iOS %s, %i tabs) at %i",
  (isIos, tabCount, index) => {
    expect(searchIndex(tabCount, isIos)).toBe(index);
  },
);

describe("withEditedTabs", () => {
  it("keeps a tab the account can't see in its slot, with its switch", () => {
    const stored = bar(
      ["discover", "library", "flow", "activity"],
      ["favorites", "playlists", "recent", "offline"],
    );
    const edited = bar(
      ["favorites", "library", "discover"],
      ["activity", "recent", "offline"],
    );

    expect(withEditedTabs(stored, edited)).toEqual([
      { id: "favorites", enabled: true },
      { id: "library", enabled: true },
      { id: "flow", enabled: true },
      { id: "discover", enabled: true },
      { id: "activity", enabled: false },
      { id: "playlists", enabled: false },
      { id: "recent", enabled: false },
      { id: "offline", enabled: false },
    ]);
  });
});

describe("libraryRowTabs", () => {
  it("lists Discover, Flows and Activity when they're out of the bar, in its order", () => {
    const entries = bar(
      ["favorites", "library", "recent"],
      ["activity", "playlists", "discover", "flow", "offline"],
    );

    expect(libraryRowTabs(entries, granting("accessFlows"))).toEqual([
      "activity",
      "discover",
      "flow",
    ]);
    expect(libraryRowTabs(entries, granting("accessPlaylists"))).toEqual([
      "activity",
      "discover",
    ]);
  });

  it("lists nothing for the default bar", () => {
    expect(libraryRowTabs(normalizeTabBar(null), everything)).toEqual([]);
  });
});
