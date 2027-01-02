import type { Flow, FlowStatusSnapshot, PlaylistStats } from "@/lib/types/flow";

/** A flow as Aurral 3.6.0's status sends it, turned on. */
export function flowFixture(overrides: Partial<Flow> = {}): Flow {
  return {
    id: "flow-1",
    name: "Chill",
    ownerUserId: 1,
    ownerUsername: null,
    enabled: true,
    size: 30,
    mix: {
      discover: 100,
      mix: 0,
      trending: 0,
      focus: 0,
      newReleases: 0,
      favorites: 0,
    },
    deepDive: false,
    recentListening: false,
    recordHistory: true,
    showInLibrary: false,
    yearFrom: null,
    yearTo: null,
    tags: [],
    excludeTags: [],
    relatedArtists: [],
    autoDownload: true,
    scheduleDays: [1],
    scheduleTime: "06:00",
    nextRunAt: null,
    lastRunAt: null,
    createdAt: Date.UTC(2026, 0, 1),
    ...overrides,
  };
}

export function statsFixture(
  overrides: Partial<PlaylistStats> = {},
): PlaylistStats {
  return {
    total: 0,
    pending: 0,
    downloading: 0,
    blocked: 0,
    done: 0,
    failed: 0,
    ...overrides,
  };
}

/** `GET /playlists/status` with nothing running and nothing listed. */
export function flowStatusFixture(
  overrides: Partial<FlowStatusSnapshot> = {},
): FlowStatusSnapshot {
  return {
    worker: {
      running: true,
      processing: false,
      currentJob: null,
      stats: statsFixture(),
    },
    slskd: { configured: false, connected: false },
    stats: statsFixture(),
    flowStats: {},
    staticStats: statsFixture(),
    staticPlaylistStats: {},
    flows: [],
    staticPlaylists: [],
    operationQueue: { processing: false, currentLabel: null },
    hint: { phase: "idle", message: "Idle" },
    ...overrides,
  };
}
