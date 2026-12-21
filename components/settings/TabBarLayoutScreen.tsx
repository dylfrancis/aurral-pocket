import { useCallback, useMemo } from "react";
import {
  SectionLayoutEditor,
  type LayoutSection,
} from "@/components/settings/SectionLayoutEditor";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useTabBarLayout } from "@/hooks/use-tab-bar";
import {
  DEFAULT_TAB_BAR,
  LOCKED_TAB,
  MAX_CHOSEN_TABS,
  MAX_TABS,
  TAB_LABELS,
  canShowTab,
  withEditedTabs,
  type TabBarEntry,
  type TabId,
} from "@/lib/tab-bar";
import type { HasPermission } from "@/lib/permissions";

type TabSection = LayoutSection & { id: TabId };

const toSections = (
  entries: readonly TabBarEntry[],
  hasPermission: HasPermission,
): TabSection[] =>
  entries
    .filter((entry) => canShowTab(entry.id, hasPermission))
    .map((entry) => ({
      id: entry.id,
      label: TAB_LABELS[entry.id],
      enabled: entry.enabled,
      locked: entry.id === LOCKED_TAB,
    }));

/**
 * Which tabs the bar shows, and in what order. Search always takes one of
 * the five places, so the list turns on at most four.
 */
export function TabBarLayoutScreen() {
  const { entries, hydrated, saveLayout } = useTabBarLayout();
  const hasPermission = useHasPermission();
  const sections = useMemo(
    () => toSections(entries, hasPermission),
    [entries, hasPermission],
  );
  const defaults = useMemo(
    () => toSections(DEFAULT_TAB_BAR, hasPermission),
    [hasPermission],
  );
  const save = useCallback(
    (next: TabSection[]) =>
      saveLayout(
        withEditedTabs(
          entries,
          next.map(({ id, enabled }) => ({ id, enabled })),
        ),
      ),
    [entries, saveLayout],
  );

  if (!hydrated) return <ScreenCenter loading />;
  return (
    <SectionLayoutEditor
      sections={sections}
      defaults={defaults}
      onSave={save}
      howTo={`Choose up to ${MAX_TABS} tabs, Search included. Hold and drag a row to reorder.`}
      maxEnabled={MAX_CHOSEN_TABS}
      footnote="Search is always in the tab bar."
    />
  );
}
