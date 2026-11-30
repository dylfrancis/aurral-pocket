import type { IconKey } from "@/constants/icons";
import { Chip } from "@/components/ui/Chip";
import type { AlbumStatus } from "@/lib/types/search";

const config: Record<
  AlbumStatus,
  {
    label: string;
    icon: IconKey;
    variant: "brand" | "subtle" | "error";
  } | null
> = {
  available: { label: "Available", icon: "done", variant: "brand" },
  inLibrary: { label: "In Library", icon: "monitored", variant: "brand" },
  searching: { label: "Searching", icon: "inProgress", variant: "brand" },
  downloading: {
    label: "Downloading",
    icon: "download",
    variant: "brand",
  },
  processing: { label: "Processing", icon: "inProgress", variant: "brand" },
  missing: null,
};

type Props = {
  status: AlbumStatus;
};

export function AlbumSearchStatusBadge({ status }: Props) {
  const entry = config[status];
  if (!entry) return null;
  return <Chip label={entry.label} icon={entry.icon} variant={entry.variant} />;
}
