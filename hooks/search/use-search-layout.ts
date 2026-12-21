import { useCallback, useMemo } from "react";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { canAccessCollections } from "@/lib/permissions";
import {
  createSectionLayoutStore,
  useSectionLayout,
} from "@/hooks/use-section-layout";
import { LAYOUT_KEYS } from "@/lib/settings-sync";

export type SearchSectionId =
  "tags" | "artists" | "albums" | "songs" | "playlists";

export type SearchSection = {
  id: SearchSectionId;
  label: string;
  enabled: boolean;
};

const DEFAULT_SEARCH_SECTIONS: readonly SearchSection[] = [
  { id: "tags", label: "Tags", enabled: true },
  { id: "artists", label: "Artists", enabled: true },
  { id: "albums", label: "Albums", enabled: true },
  { id: "songs", label: "Songs", enabled: true },
  { id: "playlists", label: "Playlists", enabled: true },
];

const store = createSectionLayoutStore(
  LAYOUT_KEYS.search,
  DEFAULT_SEARCH_SECTIONS,
);

/**
 * Which sections Search's preview and All show, and the order of its pills.
 * Playlists is left out for an account that can't open them.
 */
export function useSearchLayout() {
  // Playlists lists flows too, so either permission shows it.
  const canAccessPlaylists = canAccessCollections(useHasPermission());
  const {
    sections: stored,
    hydrated,
    saveLayout: saveStored,
  } = useSectionLayout(store);

  const sections = useMemo(() => {
    const allowed = allowedSections(stored, canAccessPlaylists);
    // Playlists can be the only one on when the account loses access to it.
    return allowed.some((section) => section.enabled)
      ? allowed
      : allowed.map((section) => ({ ...section, enabled: true }));
  }, [stored, canAccessPlaylists]);
  const defaults = useMemo(
    () => allowedSections(DEFAULT_SEARCH_SECTIONS, canAccessPlaylists),
    [canAccessPlaylists],
  );

  const saveLayout = useCallback(
    (next: SearchSection[]) => {
      // A section the account can't see keeps its switch, for when it can.
      const unseen = stored.filter(
        ({ id }) => !next.some((section) => section.id === id),
      );
      return saveStored([...next, ...unseen]);
    },
    [stored, saveStored],
  );

  return { sections, defaults, hydrated, saveLayout };
}

const allowedSections = (
  sections: readonly SearchSection[],
  canAccessPlaylists: boolean,
) =>
  sections.filter(
    (section) => canAccessPlaylists || section.id !== "playlists",
  );
