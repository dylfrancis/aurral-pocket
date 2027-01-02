import { getCalendars } from "expo-localization";
import {
  MIX_SOURCES,
  type Flow,
  type FlowFormValues,
  type FlowJob,
  type FlowPayload,
  type FlowStatusSnapshot,
  type MixCounts,
  type MixPercent,
  type MixSource,
  type PlaylistStats,
} from "@/lib/types/flow";

// Ported from Aurral's web (v3.4.0): `lib/flows.ts`,
// `frontend/src/pages/playlists/flowPageUtils.ts` and `playlistRunActivity.ts`,
// so a flow reads the same in both.

const NO_TRACKS: MixCounts = {
  discover: 0,
  mix: 0,
  trending: 0,
  focus: 0,
  newReleases: 0,
  favorites: 0,
};

const DEFAULT_FLOW_MIX: MixPercent = {
  discover: 34,
  mix: 33,
  trending: 33,
  focus: 0,
  newReleases: 0,
  favorites: 0,
};

const DEFAULT_FLOW_SIZE = 30;

const shareOf = (value: number | undefined) =>
  Number.isFinite(value) && (value ?? 0) > 0 ? (value as number) : 0;

/**
 * Splits `total` tracks across the sources by their shares, largest
 * remainders first, as Aurral does. Null when no source has a share.
 */
export function splitFlowTotal(
  shares: Partial<Record<MixSource, number>>,
  total: number,
): MixCounts | null {
  const weights = MIX_SOURCES.map((source) => ({
    source,
    share: shareOf(shares[source]),
  }));
  const sum = weights.reduce((acc, { share }) => acc + share, 0);
  if (sum <= 0) return null;
  const parts = weights.map(({ source, share }) => {
    const exact = (share / sum) * total;
    return {
      source,
      count: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });
  let left = total - parts.reduce((acc, part) => acc + part.count, 0);
  for (const part of [...parts].sort((a, b) => b.remainder - a.remainder)) {
    if (left <= 0) break;
    part.count += 1;
    left -= 1;
  }
  const counts = { ...NO_TRACKS };
  for (const { source, count } of parts) counts[source] = count;
  return counts;
}

export function flowTotal(counts: MixCounts): number {
  return MIX_SOURCES.reduce((total, source) => total + counts[source], 0);
}

/** Names a new flow can't take: flows and static playlists share them. */
export function takenNames(status: FlowStatusSnapshot | undefined): string[] {
  return [
    ...(status?.flows ?? []).map((flow) => flow.name),
    ...(status?.staticPlaylists ?? []).map((playlist) => playlist.name),
  ];
}

/** The name, or the name numbered past the ones taken, as the web picks. */
export function uniqueName(taken: readonly string[], base: string): string {
  const keys = new Set(taken.map((name) => name.trim().toLowerCase()));
  const name = base.trim() || "Flow";
  if (!keys.has(name.toLowerCase())) return name;
  for (let n = 2; ; n += 1) {
    const candidate = `${name} ${n}`;
    if (!keys.has(candidate.toLowerCase())) return candidate;
  }
}

export function flowFormValues(flow: Flow): FlowFormValues {
  return {
    name: flow.name,
    counts: splitFlowTotal(flow.mix, flow.size) ?? { ...NO_TRACKS },
    deepDive: flow.deepDive,
    recentListening: flow.recentListening,
    recordHistory: flow.recordHistory,
    autoDownload: flow.autoDownload,
    showInLibrary: flow.showInLibrary,
    yearFrom: flow.yearFrom,
    yearTo: flow.yearTo,
    tags: [...flow.tags],
    excludeTags: [...flow.excludeTags],
    relatedArtists: [...flow.relatedArtists],
    scheduleDays: [...flow.scheduleDays],
    scheduleTime: flow.scheduleTime || "00:00",
  };
}

/** The web's blank flow: "Discover", ten tracks from each of three sources. */
export function newFlowFormValues(
  takenNames: readonly string[],
): FlowFormValues {
  return {
    name: uniqueName(takenNames, "Discover"),
    counts: splitFlowTotal(DEFAULT_FLOW_MIX, DEFAULT_FLOW_SIZE) ?? NO_TRACKS,
    deepDive: false,
    recentListening: false,
    recordHistory: true,
    // Safe without a download source: a run then saves its picks for later.
    autoDownload: true,
    showInLibrary: false,
    yearFrom: null,
    yearTo: null,
    tags: [],
    excludeTags: [],
    relatedArtists: [],
    scheduleDays: [new Date().getDay()],
    scheduleTime: "00:00",
  };
}

/**
 * The counts go as the mix, and their total as the size. Show in Library is
 * left to the caller: Aurral takes it only as a change, not with a create.
 */
export function flowPayload({
  counts,
  showInLibrary: _showInLibrary,
  ...values
}: FlowFormValues): FlowPayload {
  return {
    ...values,
    name: values.name.trim(),
    size: flowTotal(counts),
    mix: counts,
  };
}

/** "1 track", "30 tracks". */
export function trackTotal(count: number): string {
  return `${count} ${count === 1 ? "track" : "tracks"}`;
}

function listPhrase(items: string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

const SOURCE_ALONE: Record<Exclude<MixSource, "focus">, string> = {
  discover: "Your recommendations",
  mix: "Artists in your Library",
  trending: "Trending this week",
  newReleases: "New releases you're missing",
  favorites: "Your favorites",
};

const SOURCE_SHORT: Record<MixSource, string> = {
  discover: "Recommendations",
  mix: "Library",
  trending: "Trending",
  focus: "Similar artists",
  newReleases: "New releases",
  favorites: "Favorites",
};

export type FlowRecipe = Pick<
  Flow,
  | "relatedArtists"
  | "recentListening"
  | "tags"
  | "excludeTags"
  | "yearFrom"
  | "yearTo"
> & { mix: Partial<Record<MixSource, number>> };

function sourcePart(sources: MixSource[], seeds: string[]): string {
  const [only, ...others] = sources;
  if (!only) return "";
  if (others.length > 0) {
    return listPhrase(
      sources.map((source) =>
        source === "focus" && seeds.length === 0
          ? "Your tags"
          : SOURCE_SHORT[source],
      ),
    );
  }
  if (only !== "focus") return SOURCE_ALONE[only];
  return seeds.length > 0 ? `Similar to ${listPhrase(seeds)}` : "Your tags";
}

function yearRange(yearFrom: number | null, yearTo: number | null): string {
  if (yearFrom != null && yearTo != null) {
    return yearFrom === yearTo ? String(yearFrom) : `${yearFrom} to ${yearTo}`;
  }
  if (yearFrom != null) return `${yearFrom} and later`;
  if (yearTo != null) return `${yearTo} and earlier`;
  return "";
}

/**
 * What a flow plays, in a line: its sources, then its tag filters and years,
 * as in "Recommendations, Library, and Trending · not christmas".
 */
export function describeFlowRecipe(recipe: FlowRecipe): string {
  const sources = MIX_SOURCES.filter((source) => (recipe.mix[source] ?? 0) > 0);
  const seeds = [
    ...recipe.relatedArtists,
    ...(recipe.recentListening ? ["your recent listening"] : []),
  ];
  return [
    sourcePart(sources, seeds),
    recipe.tags.join(", "),
    recipe.excludeTags.length > 0 ? `not ${recipe.excludeTags.join(", ")}` : "",
    yearRange(recipe.yearFrom, recipe.yearTo),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function formRecipe(values: FlowFormValues): FlowRecipe {
  return { ...values, mix: values.counts };
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Hours as the phone shows them: "7 AM", or "07:00" on a 24-hour clock. */
export function formatHour(hour: number): string {
  if (getCalendars()[0]?.uses24hourClock) {
    return `${String(hour).padStart(2, "0")}:00`;
  }
  return `${hour % 12 || 12} ${hour >= 12 ? "PM" : "AM"}`;
}

/** The hour of a schedule time such as "07:00". Off-hour times round down. */
export function scheduleHour(scheduleTime: string): number {
  const match = /^(\d{1,2}):/.exec(String(scheduleTime || "").trim());
  if (!match) return 0;
  return Math.max(0, Math.min(23, Number(match[1])));
}

function describeScheduleDays(days: number[]): string {
  const key = days.join("");
  if (key === "0123456") return "Every day";
  if (key === "12345") return "Weekdays";
  if (key === "06") return "Weekends";
  if (days.length === 1) return `${WEEKDAYS[days[0]]}s`;
  return days.map((day) => WEEKDAYS[day].slice(0, 3)).join(", ");
}

function sortedDays(days: readonly number[]): number[] {
  return [...new Set(days)]
    .filter((day) => day >= 0 && day <= 6)
    .sort((a, b) => a - b);
}

/** "Fridays at 12 AM", "Weekdays at 7 AM". Null without a day. */
export function formatFlowSchedule(
  scheduleDays: readonly number[],
  scheduleTime: string,
): string | null {
  const days = sortedDays(scheduleDays);
  if (days.length === 0) return null;
  return `${describeScheduleDays(days)} at ${formatHour(scheduleHour(scheduleTime))}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const calendarDaysBetween = (from: number, to: number) =>
  Math.round(
    (new Date(to).setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0)) /
      DAY_MS,
  );

/** "Refreshed today", "Refreshed Monday", "Refreshed Nov 3", or null. */
export function formatFlowFreshness(
  lastRunAt: number | null,
  now = Date.now(),
): string | null {
  if (lastRunAt == null || !Number.isFinite(lastRunAt) || lastRunAt <= 0) {
    return null;
  }
  const days = calendarDaysBetween(lastRunAt, now);
  if (days <= 0) return "Refreshed today";
  if (days === 1) return "Refreshed yesterday";
  const date = new Date(lastRunAt);
  if (days < 7) return `Refreshed ${WEEKDAYS[date.getDay()]}`;
  const month = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][date.getMonth()];
  const year =
    date.getFullYear() === new Date(now).getFullYear()
      ? ""
      : `, ${date.getFullYear()}`;
  return `Refreshed ${month} ${date.getDate()}${year}`;
}

/** "Next refresh tomorrow at 12 AM". Null without a day. */
export function formatNextRefresh(
  scheduleDays: readonly number[],
  scheduleTime: string,
  now = Date.now(),
): string | null {
  const days = sortedDays(scheduleDays);
  if (days.length === 0) return null;
  const hour = scheduleHour(scheduleTime);
  const today = new Date(now);
  const offset =
    [0, 1, 2, 3, 4, 5, 6, 7].find(
      (ahead) =>
        days.includes((today.getDay() + ahead) % 7) &&
        (ahead > 0 || today.getHours() < hour),
    ) ?? 7;
  const day =
    offset === 0
      ? "today"
      : offset === 1
        ? "tomorrow"
        : WEEKDAYS[(today.getDay() + offset) % 7];
  return `Next refresh ${day} at ${formatHour(hour)}`;
}

/** "1 hr 52 min", "38 min". Empty without a length. */
export function formatListLength(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "";
  const totalMinutes = Math.floor(durationMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} hr ${minutes} min` : `${minutes} min`;
}

/** Tracks the flow couldn't get: failed or cancelled, not ones on their way. */
export function countMissingTracks(jobs: readonly FlowJob[]): number {
  return jobs.filter((job) =>
    ["failed", "cancelled", "cancel_requested"].includes(job.status),
  ).length;
}

export type FlowActivity = {
  message: string;
  phase:
    | "generating"
    | "cleaning"
    | "downloading"
    | "queued"
    | "preparing"
    | "searching";
};

const GENERATION_ACTIONS = new Set(["enable", "scheduled", "manual-start"]);
const CLEANUP_ACTIONS = new Set(["disable", "delete", "reset"]);

/** The queue's label reads "action:flowId". */
function queueTarget(label: string | null) {
  const text = String(label || "").trim();
  const index = text.indexOf(":");
  return index < 0
    ? { action: text, flowId: "" }
    : { action: text.slice(0, index), flowId: text.slice(index + 1) };
}

/**
 * What Aurral is doing for this flow now, in the web's words, or null.
 * `rerunning` is a run this phone asked for that the status doesn't show yet.
 */
export function flowActivity({
  flow,
  status,
  stats,
  rerunning = false,
}: {
  flow: Flow;
  status: FlowStatusSnapshot;
  stats: PlaylistStats | undefined;
  rerunning?: boolean;
}): FlowActivity | null {
  const { processing, currentLabel } = status.operationQueue;
  const target = queueTarget(currentLabel);
  const forThisFlow = processing && target.flowId === flow.id;
  const generating = forThisFlow && GENERATION_ACTIONS.has(target.action);
  const cleaning = forThisFlow && CLEANUP_ACTIONS.has(target.action);

  if (!flow.enabled && !rerunning && !cleaning) return null;
  if (rerunning || generating) {
    return { message: "Picking new tracks…", phase: "generating" };
  }
  if (cleaning) return { message: "Removing tracks…", phase: "cleaning" };

  const pending = stats?.pending ?? 0;
  const downloading = stats?.downloading ?? 0;
  const done = stats?.done ?? 0;
  const current = status.worker.currentJob;
  if (downloading > 0 || current?.playlistType === flow.id) {
    return {
      message: `Downloading ${done} of ${pending + downloading + done}`,
      phase: "downloading",
    };
  }
  if (pending > 0) return { message: "Queued", phase: "queued" };

  const hint = status.hint;
  if (!forThisFlow || !hint.message.trim() || hint.phase === "completed") {
    return null;
  }
  const message = hint.message.trim();
  return {
    message: message.endsWith("…") ? message : `${message}…`,
    phase:
      hint.phase === "downloading" || hint.phase === "queued"
        ? hint.phase
        : "preparing",
  };
}
