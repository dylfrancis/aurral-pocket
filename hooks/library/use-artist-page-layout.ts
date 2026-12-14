import {
  createSectionLayoutStore,
  useSectionLayout,
} from "@/hooks/use-section-layout";
import { LAYOUT_KEYS } from "@/lib/settings-sync";

export type ArtistPageSectionId =
  "tags" | "favorites" | "songs" | "discography" | "similar" | "about";

export type ArtistPageSection = {
  id: ArtistPageSectionId;
  label: string;
  enabled: boolean;
};

/** Every section below the hero, in the page's own order. */
export const DEFAULT_ARTIST_PAGE_SECTIONS: readonly ArtistPageSection[] = [
  { id: "tags", label: "Tags", enabled: true },
  { id: "favorites", label: "Favorites", enabled: true },
  { id: "songs", label: "Songs", enabled: true },
  { id: "discography", label: "Discography", enabled: true },
  { id: "similar", label: "Similar Artists", enabled: true },
  { id: "about", label: "About", enabled: true },
];

const store = createSectionLayoutStore(
  LAYOUT_KEYS.artistPage,
  DEFAULT_ARTIST_PAGE_SECTIONS,
  // In Your Library and Albums & Releases, before they became one section.
  new Map([
    ["library", "discography"],
    ["releases", "discography"],
  ]),
);

/**
 * Which artist page sections show, in which order, for the signed-in
 * account. Kept on the phone: Aurral stores no artist page layout.
 */
export const useArtistPageLayout = () => useSectionLayout(store);
