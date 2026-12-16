import type { AlbumGroup, AlbumGroupTrack } from "@/lib/types/plugins";

/** The plugin's tab, or By track: the album as it is. */
export type AlbumGroupsView = "groups" | "tracks";

export function isAlbumGroupsView(value: unknown): value is AlbumGroupsView {
  return value === "groups" || value === "tracks";
}

/** What shows over a row: its disc's name, a group's heading, or neither. */
export type AlbumRowSection =
  | { kind: "disc"; title: string | null }
  | { kind: "group"; group: AlbumGroup; durationMs: number }
  /** Tracks in no group, after one. */
  | { kind: "other" };

/**
 * How a group lists one of its tracks. A key left out keeps the track's own,
 * and `""` removes it.
 */
export type AlbumRowOverride = {
  title?: string;
  number?: string;
  artist?: string;
};

export type GroupedAlbumRow<Row> = {
  row: Row;
  section: AlbumRowSection;
  override: AlbumRowOverride;
};

type Placed = AlbumGroupTrack & { group: AlbumGroup };

/** Whether any track the plugin groups is on the page, as the web asks. */
export function hasAlbumGroupMatches(
  groups: readonly AlbumGroup[],
  trackIds: ReadonlySet<string>,
): boolean {
  return groups.some((group) =>
    group.tracks.some((track) => trackIds.has(String(track.trackId))),
  );
}

/**
 * Tracks keep album order, so the queue plays what the list shows. A heading
 * marks where a group starts, and "Other tracks" where ungrouped ones follow.
 * `discHeadings` are the plain list's, one per row, which ungrouped rows keep.
 */
export function groupAlbumRows<Row>(
  rows: readonly Row[],
  discHeadings: readonly (string | null)[],
  groups: readonly AlbumGroup[],
  trackIdOf: (row: Row) => string | null,
  durationOf: (row: Row) => number,
): GroupedAlbumRow<Row>[] {
  const placed = new Map<string, Placed>(
    groups.flatMap((group) =>
      group.tracks.map((track) => [String(track.trackId), { group, ...track }]),
    ),
  );
  const placeOf = (row: Row | undefined) => {
    const id = row === undefined ? null : trackIdOf(row);
    return id === null ? undefined : placed.get(id);
  };
  const totals = new Map<AlbumGroup, number>();
  for (const row of rows) {
    const group = placeOf(row)?.group;
    if (group) totals.set(group, (totals.get(group) ?? 0) + durationOf(row));
  }
  return rows.map((row, index) => {
    const place = placeOf(row);
    const group = place?.group;
    let section: AlbumRowSection = {
      kind: "disc",
      title: group ? null : (discHeadings[index] ?? null),
    };
    if (group !== placeOf(rows[index - 1])?.group) {
      section = group
        ? { kind: "group", group, durationMs: totals.get(group) ?? 0 }
        : { kind: "other" };
    }
    return { row, section, override: rowOverride(place) };
  });
}

function rowOverride(track: Placed | undefined): AlbumRowOverride {
  return {
    ...(track?.title && { title: track.title }),
    ...(track?.number !== undefined && { number: track.number }),
    ...(track?.artist !== undefined && { artist: track.artist }),
  };
}

/**
 * The lines a group's number wraps to in a row's narrow number slot: a range
 * such as "XIII–XV" breaks after its dash.
 */
export function numberLines(number: string): string[] {
  return number.replace(/([-–—])/g, "$1\n").split("\n");
}
