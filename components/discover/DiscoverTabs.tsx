import { PillRow } from "@/components/ui/PillRow";
import type { IconKey } from "@/constants/icons";
import type { PillRowItem } from "@/components/ui/pill-row";
import {
  DISCOVER_TABS,
  type DiscoverTab,
  type DiscoverTabsProps,
} from "./discover-tabs";

const ICONS: Record<DiscoverTab, IconKey> = {
  forYou: "forYou",
  recommended: "recommended",
  playlists: "playlist",
  trending: "trending",
};

const ITEMS: PillRowItem<DiscoverTab>[] = DISCOVER_TABS.map((tab) => ({
  ...tab,
  icon: ICONS[tab.id],
}));

export function DiscoverTabs({ selected, onSelect }: DiscoverTabsProps) {
  return <PillRow items={ITEMS} selected={selected} onSelect={onSelect} />;
}
