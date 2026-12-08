import { SectionLayoutEditor } from "@/components/settings/SectionLayoutEditor";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { useSearchLayout } from "@/hooks/search/use-search-layout";

export function SearchLayoutScreen() {
  const { sections, defaults, hydrated, saveLayout } = useSearchLayout();

  if (!hydrated) return <ScreenCenter loading />;
  return (
    <SectionLayoutEditor
      sections={sections}
      defaults={defaults}
      onSave={saveLayout}
      minEnabled={1}
    />
  );
}
