import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const TABS = join(__dirname, "../../app/(app)/(tabs)");

const groups = readdirSync(TABS).filter((name) => name.startsWith("("));

// The pages push their editor by a bare path, which Expo Router resolves
// inside the current tab. A tab without one sends Edit to another tab.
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
