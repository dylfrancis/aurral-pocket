import type { NearbyShowsLocation } from "@/lib/types/search";

export type NearbyLocationMenuProps = {
  /** The short place name the trigger shows, like "Cincinnati". */
  cityLabel: string;
  /** Null until a location is saved. */
  mode: NearbyShowsLocation["source"] | null;
  /** The saved ZIP and country, shown under Enter a Location. */
  appliedZip: string;
  appliedCountry: string;
  onSelectYourLocation: () => void;
  onEnterLocation: () => void;
  triggerColor: string;
};

export const YOUR_LOCATION_LABEL = "Your Location";
export const ENTER_LOCATION_LABEL = "Enter a Location…";

/** "45202" or "75001, FR": the saved location, when there is one. */
export function savedLocationSubtitle(zip: string, country: string) {
  const trimmed = zip.trim();
  if (!trimmed) return null;
  return country.trim() ? `${trimmed}, ${country.trim()}` : trimmed;
}
