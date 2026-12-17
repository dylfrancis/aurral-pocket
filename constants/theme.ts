export const Radius = {
  /** Cards, panels, modals, hero/media surfaces */
  surface: 20,
  /** Nested list items, tabs, small menus */
  compact: 15,
  /** Every clickable action: buttons, pills, tag pills, icon buttons */
  round: 9999,
};

/** Weight-only styles for the platform system font. Spread into a text style. */
export const Fonts = {
  regular: { fontWeight: "400" },
  medium: { fontWeight: "500" },
  semiBold: { fontWeight: "600" },
  bold: { fontWeight: "700" },
} as const;
