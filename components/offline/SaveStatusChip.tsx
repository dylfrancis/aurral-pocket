import { Chip } from "@/components/ui/Chip";
import type { IconKey } from "@/constants/icons";
import { progressLine, saveStatusLine } from "@/lib/offline/format";
import type {
  SaveProgress,
  SaveState,
  SaveStatus,
} from "@/lib/offline/saved-library";

const LOOK: Record<
  Exclude<SaveState, "saved">,
  { icon: IconKey; variant: "brand" | "subtle" | "error" }
> = {
  saving: { icon: "savingOffline", variant: "brand" },
  waiting: { icon: "time", variant: "subtle" },
  incomplete: { icon: "warning", variant: "error" },
};

/** Where a save to this device stands. Nothing once it's all here. */
export function SaveStatusChip({
  status,
}: {
  status: SaveProgress | SaveStatus | null;
}) {
  if (!status || status.state === "saved") return null;
  const label =
    "item" in status ? saveStatusLine(status) : progressLine(status);
  return label ? <Chip label={label} {...LOOK[status.state]} /> : null;
}
