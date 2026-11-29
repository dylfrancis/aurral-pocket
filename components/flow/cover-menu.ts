import type { RowMenuAction } from "@/components/ui/row-menu";

export type CoverMenuProps = {
  /** The cover's side. The menu opens from a square this size, under the art. */
  size: number;
  /** Shown under the cover, as the menu's button. */
  label: string;
  actions: readonly RowMenuAction[];
  disabled?: boolean;
};
