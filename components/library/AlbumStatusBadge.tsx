import type { IconKey } from "@/constants/icons";
import { Chip } from "@/components/ui/Chip";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import {
  albumDownloadLabel,
  type AlbumDownload,
  type AlbumDownloadStage,
} from "@/lib/album-download";
import { formatReleaseWait } from "@/lib/album-status";
import type { Album, DownloadStatusValue } from "@/lib/types/library";

type AlbumStatus =
  | "complete"
  | "unreleased"
  | "blocked"
  | "cancelled"
  | "failed"
  | "monitored"
  | "unmonitored";

const OVERRIDING_STATUSES: ReadonlySet<DownloadStatusValue> = new Set([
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

type ChipLook = { icon: IconKey; variant: "brand" | "subtle" | "error" };

const statusConfig: Record<AlbumStatus, ChipLook & { label: string }> = {
  complete: { label: "Complete", icon: "done", variant: "brand" },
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

const stageLook: Record<AlbumDownloadStage, ChipLook> = {
  queued: { icon: "time", variant: "subtle" },
  searching: { icon: "search", variant: "brand" },
  downloading: { icon: "download", variant: "brand" },
  processing: { icon: "inProgress", variant: "brand" },
  landing: { icon: "inProgress", variant: "brand" },
};

// The chip is shorter than a comfortable target, with another chip beside it.
const CHIP_HIT_SLOP = { top: 10, bottom: 10 };

type AlbumStatusBadgeProps = {
  album: Album;
  /** Every track the album page lists has a file. */
  complete: boolean;
  downloadStatus?: DownloadStatusValue;
  /** Shown in place of the album's status. */
  download?: AlbumDownload | null;
  onPressDownload?: () => void;
};

export function AlbumStatusBadge({
  album,
  complete,
  downloadStatus,
  download,
  onPressDownload,
}: AlbumStatusBadgeProps) {
  useDateTimeFormat();
  if (download && !complete) {
    return (
      <Chip
        label={albumDownloadLabel(download)}
        {...stageLook[download.stage]}
        hitSlop={CHIP_HIT_SLOP}
        onPress={onPressDownload}
      />
    );
  }
  const status = getAlbumStatus(album, complete, downloadStatus);
  const config = statusConfig[status];
  const label =
    status === "unreleased"
      ? formatReleaseWait(album.releaseDate)
      : config.label;

  return <Chip label={label} icon={config.icon} variant={config.variant} />;
}
