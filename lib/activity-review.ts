import type { ActivityItem } from "@/lib/types/activity";

/** An approval or denial. `statusLabel` shows until Aurral sends the track's. */
export type ReviewDecision = { jobId: string; statusLabel: string };

/**
 * Drops each decided track's own row. An album stays, with its decided tracks
 * in progress.
 */
export function applyReviewDecisions(
  items: ActivityItem[],
  decisions: ReviewDecision[],
): ActivityItem[] {
  if (decisions.length === 0) return items;
  const decisionFor = (item: ActivityItem) =>
    item.status === "blocked"
      ? decisions.find((decision) => decision.jobId === item.jobId)
      : undefined;

  return items.flatMap((item) => {
    if (decisionFor(item)) return [];
    const firstDecision = item.children?.map(decisionFor).find(Boolean);
    if (!firstDecision || !item.children) return [item];
    const children = item.children.map((track) => {
      const decision = decisionFor(track);
      return decision ? asInProgress(track, decision.statusLabel) : track;
    });
    const album = { ...item, children };
    return children.some((track) => track.status === "blocked")
      ? [album]
      : [asInProgress(album, firstDecision.statusLabel)];
  });
}

function asInProgress(item: ActivityItem, statusLabel: string): ActivityItem {
  return { ...item, status: "processing", statusLabel };
}

/** Aurral puts the reason in a blocked track's subtitle, without a capital. */
export function reviewReason(item: ActivityItem): string | null {
  if (item.status !== "blocked" || item.kind === "album_download") return null;
  const reason = item.subtitle?.trim();
  return reason ? reason[0].toUpperCase() + reason.slice(1) : null;
}
