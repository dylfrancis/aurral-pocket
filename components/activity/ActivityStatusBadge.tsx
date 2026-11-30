import type { IconKey } from "@/constants/icons";
import { Chip } from "@/components/ui/Chip";
import { formatReleaseWait } from "@/lib/album-status";
import type { DownloadStatusEntry } from "@/lib/types/library";
import type { ActivityItem } from "@/lib/types/activity";

type BadgeConfig = {
  label: string;
  icon: IconKey;
  variant: "brand" | "subtle" | "error";
};

function resolveBadge(
  item: ActivityItem,
  downloadEntry: DownloadStatusEntry | undefined,
): BadgeConfig {
  const downloadStatus = downloadEntry?.status;
  switch (downloadStatus) {
    case "adding":
      return { label: "Adding...", icon: "inProgress", variant: "brand" };
    case "searching":
      return { label: "Searching...", icon: "inProgress", variant: "brand" };
    case "downloading":
      return {
        label: "Downloading...",
        icon: "download",
        variant: "brand",
      };
    case "moving":
      return { label: "Moving...", icon: "inProgress", variant: "brand" };
    case "processing":
      return { label: "Processing", icon: "inProgress", variant: "brand" };
    case "added":
    case "available":
    case "complete":
      return {
        label: "Available",
        icon: "done",
        variant: "brand",
      };
    case "queued":
      return { label: "Queued", icon: "time", variant: "subtle" };
    case "unreleased":
      return {
        label: formatReleaseWait(downloadEntry?.releaseDate),
        icon: "calendar",
        variant: "subtle",
      };
    case "blocked":
      return {
        label: "Needs attention",
        icon: "warning",
        variant: "error",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        icon: "cancel",
        variant: "subtle",
      };
    case "partial":
      return {
        label: "Partially available",
        icon: "partial",
        variant: "subtle",
      };
    // Aurral marks its request completed at once, so the row's own label
    // would read as done for an album with nothing on disk or queued.
    case "missing":
      return {
        label: "Missing",
        icon: "warning",
        variant: "subtle",
      };
  }

  if (downloadStatus === "failed" || item.status === "failed") {
    return { label: "Failed", icon: "failed", variant: "error" };
  }

  if (item.status === "cancelled") {
    return {
      label: item.statusLabel || "Cancelled",
      icon: "cancel",
      variant: "subtle",
    };
  }

  // Aurral renders the label ("Added", "Reused", ...). Prefer it over
  // anything Pocket would invent for the same status.
  if (item.statusLabel) {
    const settled = item.status === "completed";
    return {
      label: item.statusLabel,
      icon: settled ? "done" : "inProgress",
      variant: settled ? "brand" : "subtle",
    };
  }

  if (item.status === "available" || item.status === "completed") {
    return { label: "Available", icon: "done", variant: "brand" };
  }
  if (item.status === "processing" || item.status === "pending") {
    return { label: "Processing", icon: "inProgress", variant: "brand" };
  }
  if (item.status === "blocked") {
    return { label: "Blocked", icon: "block", variant: "error" };
  }
  return { label: "Requested", icon: "time", variant: "subtle" };
}

type ActivityStatusBadgeProps = {
  item: ActivityItem;
  downloadEntry?: DownloadStatusEntry;
};

export function ActivityStatusBadge({
  item,
  downloadEntry,
}: ActivityStatusBadgeProps) {
  const { label, icon, variant } = resolveBadge(item, downloadEntry);
  return <Chip label={label} icon={icon} variant={variant} />;
}
