import { useState, type ReactElement, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AlbumCategoryList } from "@/components/artist/AlbumCategoryList";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { EmptyState } from "@/components/library/EmptyState";
import { PillRow } from "@/components/ui/PillRow";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { RELEASE_SECTIONS, type ReleaseSection } from "@/lib/release-groups";
import type { Album, ReleaseGroup } from "@/lib/types/library";

type DiscographyView = "library" | "notInLibrary";

const DISCOGRAPHY_VIEWS: readonly { id: DiscographyView; label: string }[] = [
  { id: "library", label: "In Library" },
  { id: "notInLibrary", label: "Not in Library" },
];

type Rows<T> = {
  /** Each row's releases, newest first. */
  grouped: Map<ReleaseSection, T[]> | null;
  renderItem: (item: T) => ReactElement;
  onNavigate?: (section: ReleaseSection, label: string) => void;
};

type DiscographySectionProps = {
  /** Null for an artist outside the Library. */
  library: (Rows<Album> & { error: unknown; onRetry: () => void }) | null;
  notInLibrary: Rows<ReleaseGroup>;
  isLoading: boolean;
};

/**
 * A Library artist's only view titles the section, so it says whether you
 * own what's listed.
 */
export function DiscographySection({
  library,
  notInLibrary,
  isLoading,
}: DiscographySectionProps) {
  // Not remembered, unlike Songs: each artist opens on what the Library holds.
  const [chosen, setChosen] = useState<DiscographyView>("library");

  if (isLoading) {
    return (
      <SectionFrame title="Discography">
        <AlbumCategorySkeleton />
      </SectionFrame>
    );
  }

  const available: Record<DiscographyView, boolean> = {
    // A failed read keeps its pill, so Try Again stays in reach.
    library: !!library && (!!library.error || !!library.grouped?.size),
    notInLibrary: !!notInLibrary.grouped?.size,
  };
  const views = DISCOGRAPHY_VIEWS.filter((view) => available[view.id]);
  const current = available[chosen] ? chosen : views[0]?.id;

  if (!current) {
    return library ? (
      <EmptyState icon="album" message="No albums in library" />
    ) : null;
  }

  const title = library && views.length === 1 ? views[0].label : "Discography";

  return (
    <SectionFrame
      title={title}
      pills={
        views.length > 1 ? (
          <PillRow
            items={views}
            selected={current}
            onSelect={setChosen}
            size="small"
          />
        ) : null
      }
    >
      {current === "library" && library ? (
        library.error ? (
          <EmptyState
            icon="offline"
            message="Failed to load albums"
            actionLabel="Try Again"
            onAction={library.onRetry}
          />
        ) : (
          <CategoryRows view="library" rows={library} keyOf={(a) => a.id} />
        )
      ) : (
        <CategoryRows
          view="notInLibrary"
          rows={notInLibrary}
          keyOf={(rg) => rg.id}
        />
      )}
    </SectionFrame>
  );
}

function CategoryRows<T>({
  view,
  rows,
  keyOf,
}: {
  view: DiscographyView;
  rows: Rows<T>;
  keyOf: (item: T) => string;
}) {
  return RELEASE_SECTIONS.map(({ section, label }) => {
    const items = rows.grouped?.get(section);
    if (!items?.length) return null;
    return (
      <AlbumCategoryList
        // Switching views starts each row back at its first card.
        key={`${view}-${section}`}
        section={section}
        label={label}
        items={items}
        keyExtractor={keyOf}
        renderItem={rows.renderItem}
        onNavigate={rows.onNavigate}
      />
    );
  });
}

/** The pill row runs to the screen's edges, as the rows below it do. */
function SectionFrame({
  title,
  pills,
  children,
}: {
  title: string;
  pills?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.container}>
      <SectionLabel style={styles.label}>{title}</SectionLabel>
      {pills ? <View style={styles.pills}>{pills}</View> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 8,
  },
  label: {
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  // With the label's margin, the gap the songs section leaves above its pills.
  pills: {
    paddingTop: 4,
    paddingBottom: 4,
  },
});
