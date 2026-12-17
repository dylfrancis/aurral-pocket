import { contrastRatio, type HexColor } from "@/lib/color";
import { themePalette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import type { ThemeMode } from "@/lib/types/theme";

const MODES: readonly ThemeMode[] = ["light", "dark"];

function builtIn(id: string) {
  return BUILT_IN_THEMES.find((theme) => theme.id === id)!;
}

describe("matches what Aurral web 3.4.0 works out from the same theme", () => {
  // Printed by the web's own `createThemePalette` and `tintSeedWithArtwork`.
  it.each([
    ["nord", "dark", {}, ["#2e3440", "#3c424f", "#88c0d0", "#2e3440"]],
    ["nord", "light", {}, ["#e5e9f0", "#dadde4", "#398eac", "#000000"]],
    // Its accent is too light for the background as it is.
    ["everforest", "light", {}, ["#fdf6e3", "#f1ead8", "#859800", "#000000"]],
    // Dark only: the light one is made from it.
    ["dracula", "light", {}, ["#f7f8ff", "#ebecf3", "#a67ce0", "#20201b"]],
    [
      "nord",
      "dark",
      { artwork: "#1f5fd0" },
      ["#2e343f", "#3c424e", "#3778eb", "#000000"],
    ],
    [
      "nord",
      "light",
      { artwork: "#1f5fd0" },
      ["#e4e9f3", "#d9dde7", "#1f5fd0", "#e4e9f3"],
    ],
  ] as const)("%s, %s, %j", (id, mode, overrides, expected) => {
    const palette = themePalette(builtIn(id), mode, overrides);

    expect([
      palette.background,
      palette.card,
      palette.brand,
      palette.buttonPrimaryText,
    ]).toEqual(expected);
  });

  it("text and status colors on a light theme", () => {
    const palette = themePalette(builtIn("gruvbox"), "light");

    expect([
      palette.text,
      palette.subtle,
      palette.tertiary,
      palette.error,
      palette.complete,
    ]).toEqual(["#47413d", "#625c57", "#7b7470", "#9d0006", "#306948"]);
  });
});

describe("stays readable", () => {
  const accents: (HexColor | null)[] = [
    null,
    "#eab308",
    "#0a1a5c",
    "#ffffff",
    "#000000",
  ];
  const cases = BUILT_IN_THEMES.flatMap((theme) =>
    MODES.flatMap((mode) =>
      accents.map((accent) => [theme.name, mode, accent, theme] as const),
    ),
  );

  it.each(cases)("%s, %s, accent %s", (_name, mode, accent, theme) => {
    const palette = themePalette(theme, mode, { accent });
    const onSheet = (color: string) => contrastRatio(color, palette.surfaceMid);

    // A sheet's surface is the hardest of the app's to read on.
    for (const role of ["text", "subtle", "error", "warning"] as const) {
      expect(onSheet(palette[role])).toBeGreaterThanOrEqual(4.5);
    }
    expect(onSheet(palette.brandStrong)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(palette.brand, palette.background),
    ).toBeGreaterThanOrEqual(2.99);
    expect(
      contrastRatio(palette.buttonPrimaryText, palette.brand),
    ).toBeGreaterThanOrEqual(4.5);
    // A switch's thumb is white on both platforms.
    expect(
      contrastRatio(palette.switchThumb, palette.switchOn),
    ).toBeGreaterThanOrEqual(1.59);
  });
});

it("colors from the playing song over a picked accent", () => {
  const theme = builtIn("github");

  expect(
    themePalette(theme, "dark", { accent: "#84cc16", artwork: "#e0402a" }),
  ).toEqual(themePalette(theme, "dark", { artwork: "#e0402a" }));
});
