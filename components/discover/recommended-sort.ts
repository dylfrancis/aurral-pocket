import type { IconKey } from "@/constants/icons";
import type { RecommendedSort } from "@/lib/discover/recommended";

export const RECOMMENDED_SORT_OPTIONS: {
  key: RecommendedSort;
  label: string;
  icon: IconKey;
}[] = [
  {
    key: "rank",
    label: "Best Match",
    icon: "recommended",
  },
  {
    key: "newest",
    label: "Newest First",
    icon: "newest",
  },
  {
    key: "oldest",
    label: "Oldest First",
    icon: "calendar",
  },
  {
    key: "name-asc",
    label: "Name A-Z",
    icon: "alphabetical",
  },
  {
    key: "name-desc",
    label: "Name Z-A",
    icon: "alphabetical",
  },
];
