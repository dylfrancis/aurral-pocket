import type { ReactElement } from "react";
import type { RowMenuAction } from "@/components/ui/row-menu";

export type SharedLinkRowProps = {
  key: string;
  title: string;
  subtitle: string;
  actions: readonly RowMenuAction[];
  disabled?: boolean;
};

/** Builds a Shared Links row, which a tap opens a native menu from. */
export type SharedLinkRowBuilder = (props: SharedLinkRowProps) => ReactElement;
