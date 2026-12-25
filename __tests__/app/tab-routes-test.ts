import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { QUEUE_PAGES } from "@/lib/player/queue-page";
import { TAB_GROUPS, TAB_IDS } from "@/lib/tab-bar";
import {
  TABS_DIR as TABS,
  groupsOfFolder,
  routesIn,
  tabGroups,
} from "@/test-support/tab-routes";

const groups = tabGroups();

it.each(TAB_IDS)("the %s tab has a stack and a first screen", (id) => {
  const group = join(TABS, TAB_GROUPS[id]);
  expect(existsSync(join(group, "_layout.tsx"))).toBe(true);
  expect(
    existsSync(join(group, id === "activity" ? "queue.tsx" : "index.tsx")),
  ).toBe(true);
});

// A misspelt group in a shared folder's name would add a tab with no stack.
it("every group a shared folder names is a tab with its own stack", () => {
  const strays = readdirSync(TABS)
    .flatMap(groupsOfFolder)
    .filter((group) => !existsSync(join(TABS, group, "_layout.tsx")));
  expect(strays).toEqual([]);
});

// The pages push their editor by a bare path, which Expo Router resolves
// inside the current tab. A tab without one sends Edit to another tab, which
// may not be in the bar.
it.each([
  ["playlist/[id].tsx", "playlist-edit.tsx"],
  ["flow/[id].tsx", "flow-edit.tsx"],
])("every tab with %s opens %s in the same tab", (page, editor) => {
  const missing = groups.filter((group) => {
    const routes = routesIn(group);
    return routes.includes(page) && !routes.includes(editor);
  });
  expect(missing).toEqual([]);
});

// Discover opens under Library when it's not in the bar, and its links are
// bare paths, so Library needs every page they lead to.
it("Library has every page Discover opens", () => {
  const library = routesIn("(library)");
  const missing = routesIn("(discover)")
    .filter((path) => path !== "_layout.tsx" && path !== "index.tsx")
    .filter((path) => !library.includes(path));
  expect(missing).toEqual([]);
});

// "Next from …" in the queue opens its page in the Library tab.
it("Library has every page a queue can start from", () => {
  const library = routesIn("(library)");
  const missing = QUEUE_PAGES.map((path) =>
    path === "/" ? "index.tsx" : `${path.slice(1)}.tsx`,
  ).filter((path) => !library.includes(path));
  expect(missing).toEqual([]);
});

// Search's Discover playlist rows open their page by a bare path, so without
// it in Search a tap would jump to another tab.
it("Search has the page its Discover playlist rows open", () => {
  expect(routesIn("(search)")).toContain("editorial/[provider]/[id].tsx");
});
