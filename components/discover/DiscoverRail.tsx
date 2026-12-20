import { Fragment, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { NearCovers, RailScroll } from "@/components/ui/LazyCovers";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { ViewAllCard } from "./ViewAllCard";

/** Cards a rail shows before its View All card, unless it says otherwise. */
const MAX_VISIBLE = 12;

type DiscoverRailProps<T> = {
  title: string;
  /** Drawn after the title, like a genre rail's tag. */
  accent?: ReactNode;
  /** How many there are in all, drawn after the title. */
  count?: number;
  items: readonly T[];
  keyOf: (item: T, index: number) => string;
  renderItem: (item: T) => ReactNode;
  /** The cards' width, so the View All card matches them. */
  cardSize: number;
  /** "circle" for artists, so the loading cards match the round ones. */
  cardShape?: "square" | "circle";
  isLoading?: boolean;
  onViewAll?: () => void;
  /** Cards shown before the View All card. */
  maxVisible?: number;
  /**
   * Ends the row with a View All card even when every item fits, for a list
   * that can load more on its own page.
   */
  viewAllCard?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * A titled horizontal row of cards for Discover. It keeps the same header
 * while loading, and renders nothing once loaded with no items.
 */
export function DiscoverRail<T>({
  title,
  accent,
  count,
  items,
  keyOf,
  renderItem,
  cardSize,
  cardShape = "square",
  isLoading = false,
  onViewAll,
  maxVisible = MAX_VISIBLE,
  viewAllCard,
  style,
}: DiscoverRailProps<T>) {
  if (!isLoading && items.length === 0) return null;

  return (
    <NearCovers style={style}>
      <SectionHeader
        title={title}
        accent={accent}
        count={count}
        onNavigate={onViewAll}
      />
      {isLoading ? (
        <AlbumCategorySkeleton shape={cardShape} header={false} />
      ) : (
        <RailScroll cardWidth={cardSize}>
          {items.slice(0, maxVisible).map((item, index) => (
            <Fragment key={keyOf(item, index)}>{renderItem(item)}</Fragment>
          ))}
          {(viewAllCard ?? items.length > maxVisible) && onViewAll ? (
            <ViewAllCard size={cardSize} onPress={onViewAll} />
          ) : null}
        </RailScroll>
      )}
    </NearCovers>
  );
}
