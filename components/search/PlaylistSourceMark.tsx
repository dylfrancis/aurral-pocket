import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";

const MARK_SIZE = 13;

/** Unlabelled, since the source's name follows it. */
export function PlaylistSourceMark({ icon }: { icon: IconKey }) {
  const colors = useColors();
  return <AppIcon name={icon} size={MARK_SIZE} color={colors.subtle} />;
}
