export type DiscoverTab = "forYou" | "explore" | "newReleases" | "trending";

export type DiscoverTabsProps = {
  selected: DiscoverTab;
  onSelect: (tab: DiscoverTab) => void;
};

export const DISCOVER_TABS: readonly { id: DiscoverTab; label: string }[] = [
  { id: "forYou", label: "For You" },
  { id: "explore", label: "Explore" },
  { id: "newReleases", label: "New Releases" },
  { id: "trending", label: "Trending" },
];
