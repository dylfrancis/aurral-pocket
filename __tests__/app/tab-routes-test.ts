import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TAB_GROUPS, TAB_IDS } from "@/lib/tab-bar";

const TABS = join(__dirname, "../../app/(app)/(tabs)");

const groups = readdirSync(TABS).filter((name) => name.startsWith("("));

/** A group's route files, as paths inside it. */
const routesIn = (group: string) =>
  readdirSync(join(TABS, group), { recursive: true, encoding: "utf8" }).filter(
    (path) => path.endsWith(".tsx"),
  );

it.each(TAB_IDS)("the %s tab has a stack and a first screen", (id) => {
  const group = join(TABS, TAB_GROUPS[id]);
  expect(existsSync(join(group, "_layout.tsx"))).toBe(true);
  expect(
    existsSync(join(group, id === "activity" ? "queue.tsx" : "index.tsx")),
  ).toBe(true);
});

// The pages push their editor by a bare path, which Expo Router resolves
// inside the current tab. A tab without one sends Edit to another tab, which
// may not be in the bar.
it.each([
  ["playlist/[id].tsx", "playlist-edit.tsx"],
  ["flow/[id].tsx", "flow-edit.tsx"],
])("every tab with %s opens %s in the same tab", (page, editor) => {
  const missing = groups.filter(
    (group) =>
      existsSync(join(TABS, group, page)) &&
      !existsSync(join(TABS, group, editor)),
  );
  expect(missing).toEqual([]);
});

// Discover opens under Library when it's not in the bar, and its links are
// bare paths, so Library needs every page they lead to.
it("Library has every page Discover opens", () => {
  const missing = routesIn("(discover)")
    .filter((path) => path !== "_layout.tsx" && path !== "index.tsx")
    .filter((path) => !existsSync(join(TABS, "(library)", path)));
  expect(missing).toEqual([]);
});

// Search's Discover playlist rows open their page by a bare path, so without
// it in Search a tap would jump to another tab.
it("Search has the page its Discover playlist rows open", () => {
  expect(
    existsSync(join(TABS, "(search)", "editorial/[provider]/[id].tsx")),
  ).toBe(true);
});
