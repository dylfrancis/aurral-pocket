import { formatDate, formatTime } from "@/lib/date-time";
import type { ShazamHistory, ShazamHistoryEntry } from "@/lib/shazam/history";

export type ShazamHistorySection = {
  title: string;
  data: ShazamHistoryEntry[];
};

function startOfDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

function daysAgoIfRecent(at: number, now: Date): 0 | 1 | null {
  const day = startOfDay(new Date(at));
  if (day === startOfDay(now)) return 0;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return day === startOfDay(yesterday) ? 1 : null;
}

const yearIfNotThis = (date: Date, now: Date) =>
  date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const };

function dayLabel(at: number, now: Date): string {
  const ago = daysAgoIfRecent(at, now);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  const date = new Date(at);
  return formatDate(date, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...yearIfNotThis(date, now),
  });
}

/** The time of day a song was identified, under its day's heading. */
export function identifiedTime(at: number): string {
  return formatTime(new Date(at), { hour: "numeric", minute: "2-digit" });
}

/**
 * When a song was identified, in a list with no day headings: the time
 * today, "Yesterday", or the date.
 */
export function identifiedWhen(at: number, now: Date = new Date()): string {
  const ago = daysAgoIfRecent(at, now);
  if (ago === 0) return identifiedTime(at);
  if (ago === 1) return "Yesterday";
  const date = new Date(at);
  return formatDate(date, {
    month: "short",
    day: "numeric",
    ...yearIfNotThis(date, now),
  });
}

/** The history by the day each song was last identified, newest first. */
export function groupHistoryByDay(
  history: ShazamHistory,
  now: Date = new Date(),
): ShazamHistorySection[] {
  const sections: ShazamHistorySection[] = [];
  for (const entry of history) {
    const title = dayLabel(entry.identifiedAt, now);
    const last = sections.at(-1);
    if (last?.title === title) last.data.push(entry);
    else sections.push({ title, data: [entry] });
  }
  return sections;
}
