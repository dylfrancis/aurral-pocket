import {
  menuOptionSection,
  type MenuOption,
} from "@/components/ui/MenuOptions";
import type { ViewMode } from "@/hooks/use-view-mode";

const VIEW_OPTIONS: MenuOption<ViewMode>[] = [
  { key: "list", label: "List", icon: "viewList" },
  {
    key: "grid",
    label: "Grid",
    icon: "viewGrid",
  },
];

/** The filter menu's View section, for choosing rows or a grid. */
export function viewModeMenuSection(
  mode: ViewMode,
  onChange: (mode: ViewMode) => void,
) {
  return menuOptionSection("View", VIEW_OPTIONS, mode, onChange);
}
