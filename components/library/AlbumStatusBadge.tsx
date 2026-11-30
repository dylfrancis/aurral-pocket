import type { IconKey } from "@/constants/icons";
import { Chip } from "@/components/ui/Chip";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { formatReleaseWait } from "@/lib/album-status";
import type { Album, DownloadStatusValue } from "@/lib/types/library";

type AlbumStatus =
  | "complete"
  | "adding"
  | "searching"
  | "downloading"
  | "moving"
  | "processing"
  | "queued"
  | "unreleased"
  | "blocked"
  | "cancelled"
  | "failed"
  | "monitored"
  | "unmonitored";

const OVERRIDING_STATUSES: ReadonlySet<DownloadStatusValue> = new Set([
  "adding",
  "searching",
  "downloading",
  "moving",
  "processing",
  "queued",
  "unreleased",
  "blocked",
  "cancelled",
  "failed",
]);

function getAlbumStatus(
  album: Album,
  complete: boolean,
  downloadStatus?: DownloadStatusValue,
): AlbumStatus {
  if (complete) return "complete";
  if (downloadStatus && OVERRIDING_STATUSES.has(downloadStatus))
    return downloadStatus as AlbumStatus;
  if (album.monitored) return "monitored";
  return "unmonitored";
}

const statusConfig: Record<
  AlbumStatus,
  {
    label: string;
    icon: IconKey;
    variant: "brand" | "subtle" | "error";
  }
> = {
  complete: { label: "Complete", icon: "done", variant: "brand" },
  adding: { label: "Adding...", icon: "inProgress", variant: "brand" },
  searching: { label: "Searching...", icon: "inProgress", variant: "brand" },
  downloading: {
    label: "Downloading...",
    icon: "download",
    variant: "brand",
  },
  moving: { label: "Moving...", icon: "inProgress", variant: "brand" },
  processing: {
    label: "Processing...",
    icon: "inProgress",
    variant: "brand",
  },
  queued: { label: "Queued", icon: "time", variant: "subtle" },
  unreleased: { label: "", icon: "calendar", variant: "subtle" },
  blocked: {
    label: "Needs attention",
    icon: "warning",
    variant: "error",
  },
  cancelled: {
    label: "Cancelled",
    icon: "cancel",
    variant: "subtle",
  },
  failed: { label: "Failed", icon: "failed", variant: "error" },
  monitored: { label: "Monitored", icon: "monitored", variant: "subtle" },
  unmonitored: {
    label: "Unmonitored",
    icon: "unmonitored",
    variant: "subtle",
  },
};

type AlbumStatusBadgeProps = {
  album: Album;
  /** Every track the album page lists has a file. */
  complete: boolean;
  downloadStatus?: DownloadStatusValue;
};

export function AlbumStatusBadge({
  album,
  complete,
  downloadStatus,
}: AlbumStatusBadgeProps) {
  useDateTimeFormat();
  const status = getAlbumStatus(album, complete, downloadStatus);
  const config = statusConfig[status];
  const label =
    status === "unreleased"
      ? formatReleaseWait(album.releaseDate)
      : config.label;

  return <Chip label={label} icon={config.icon} variant={config.variant} />;
}
