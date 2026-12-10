// The route files each tab group has. A folder named for several groups, like
// `(library,search)`, holds routes Expo Router gives each of those tabs.
import { readdirSync } from "node:fs";
import { join } from "node:path";

export const TABS_DIR = join(__dirname, "../app/(app)/(tabs)");

/** The groups a folder's routes belong to: `(a,b)` gives `(a)` and `(b)`. */
export const groupsOfFolder = (folder: string): string[] =>
  /^\(.+\)$/.test(folder)
    ? folder
        .slice(1, -1)
        .split(",")
        .map((group) => `(${group})`)
    : [];

const folders = () =>
  readdirSync(TABS_DIR).filter((name) => name.startsWith("("));

/** Every tab group, whether it has a folder of its own or is only named in a shared one. */
export const tabGroups = (): string[] =>
  [...new Set(folders().flatMap(groupsOfFolder))].sort();

/** A group's route files as paths inside it, such as `artist/[mbid].tsx`. */
export const routesIn = (group: string): string[] =>
  folders()
    .filter((folder) => groupsOfFolder(folder).includes(group))
    .flatMap((folder) =>
      readdirSync(join(TABS_DIR, folder), {
        recursive: true,
        encoding: "utf8",
      }),
    )
    .filter((path) => path.endsWith(".tsx"));
