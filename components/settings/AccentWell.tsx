import type { HexColor } from "@/lib/color";

export type AccentWellProps = {
  color: HexColor;
  onPick: (color: HexColor) => void;
};

/** iOS's color picker. Android has none, and opens AccentSheet instead. */
export function AccentWell(_props: AccentWellProps) {
  return null;
}
