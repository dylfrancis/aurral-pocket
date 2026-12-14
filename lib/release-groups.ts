import type {
  Album,
  PrimaryReleaseType,
  ReleaseGroup,
  SecondaryReleaseType,
} from "@/lib/types/library";

export type ReleaseSection =
  "albums" | "singles-eps" | "compilations" | "broadcasts" | "other";

/** As on the web, except that EPs and Singles share a row. */
export const RELEASE_SECTIONS: { section: ReleaseSection; label: string }[] = [
  { section: "albums", label: "Albums" },
  { section: "singles-eps", label: "Singles & EPs" },
  { section: "compilations", label: "Compilations" },
  { section: "broadcasts", label: "Broadcasts" },
  { section: "other", label: "Other" },
];

export type SingleOrEpType = "both" | "Single" | "EP";

export const SINGLE_OR_EP_TYPES: { key: SingleOrEpType; label: string }[] = [
  { key: "both", label: "Singles & EPs" },
  { key: "Single", label: "Singles" },
  { key: "EP", label: "EPs" },
];

// A compilation of any primary type goes to Compilations first.
const SECTION_OF_TYPE: Partial<Record<PrimaryReleaseType, ReleaseSection>> = {
  Album: "albums",
  EP: "singles-eps",
  Single: "singles-eps",
  Broadcast: "broadcasts",
  Other: "other",
};

const POPULAR_KIND_ORDER = ["Album", "EP", "Single"];

const isCompilation = (
  primary: PrimaryReleaseType,
  secondary: SecondaryReleaseType[],
) => primary === "Compilation" || secondary.includes("Compilation");

const compareDates = (a: ReleaseGroup, b: ReleaseGroup) =>
  (a["first-release-date"] ?? "").localeCompare(b["first-release-date"] ?? "");

function popularKindRank(rg: ReleaseGroup) {
  if (rg["secondary-types"].length > 0) return POPULAR_KIND_ORDER.length;
  const rank = POPULAR_KIND_ORDER.indexOf(rg["primary-type"]);
  return rank === -1 ? POPULAR_KIND_ORDER.length : rank;
}

export function comparePopularReleases(a: ReleaseGroup, b: ReleaseGroup) {
  return (
    (b.listenerCount ?? 0) - (a.listenerCount ?? 0) ||
    popularKindRank(a) - popularKindRank(b) ||
    compareDates(b, a)
  );
}

/** The row a release goes in, or none for a type the page doesn't list. */
function releaseSection(
  primary: PrimaryReleaseType,
  secondary: SecondaryReleaseType[],
): ReleaseSection | undefined {
  return isCompilation(primary, secondary)
    ? "compilations"
    : SECTION_OF_TYPE[primary];
}

export function matchesReleaseSection(
  rg: ReleaseGroup,
  section: ReleaseSection,
) {
  return releaseSection(rg["primary-type"], rg["secondary-types"]) === section;
}

export function librarySection(album: Album): ReleaseSection | undefined {
  return releaseSection(album.albumType ?? "Album", album.secondaryTypes ?? []);
}

/** "EP" or "Single" for a Library album in the row that holds both. */
export function singleOrEpLabel(album: Album) {
  return librarySection(album) === "singles-eps" ? album.albumType : undefined;
}

export function groupReleasesBySection(releaseGroups: ReleaseGroup[]) {
  const grouped = new Map<ReleaseSection, ReleaseGroup[]>();
  for (const { section } of RELEASE_SECTIONS) {
    const releases = releaseGroups
      .filter((rg) => matchesReleaseSection(rg, section))
      .sort((a, b) => compareDates(b, a));
    if (releases.length > 0) grouped.set(section, releases);
  }
  return grouped;
}
