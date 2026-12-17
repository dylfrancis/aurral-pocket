import { isDarkColor, normalizeHex, type HexColor } from "@/lib/color";
import { isRecord } from "@/lib/is-record";
import { BUILT_IN_THEMES, DEFAULT_THEME_ID } from "@/lib/theme/presets";
import {
  THEME_APPEARANCES,
  type Theme,
  type ThemeAppearance,
  type ThemeChoices,
  type ThemeDocument,
  type ThemeMode,
  type ThemeSeed,
  type ThemeSettings,
} from "@/lib/types/theme";

// Aurral's own limits, from its `backend/services/userTheme.ts`.
const DOCUMENT_VERSION = 2;
const MAX_CUSTOM_THEMES = 50;

const SEED_ROLES = [
  "background",
  "text",
  "accent",
  "danger",
  "warning",
  "success",
  "info",
] as const;

/** The web's defaults, which an account with no saved theme shows there too. */
export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  document: {
    version: DOCUMENT_VERSION,
    themeId: DEFAULT_THEME_ID,
    appearance: "system",
    matchArtwork: true,
    themes: [],
  },
  accent: null,
  syncs: true,
  unsent: {},
};

function findAppearance(value: unknown): ThemeAppearance | undefined {
  return THEME_APPEARANCES.find((appearance) => appearance === value);
}

export function findTheme(id: string, custom: readonly Theme[]): Theme | null {
  const themes: readonly Theme[] = [...BUILT_IN_THEMES, ...custom];
  return themes.find((theme) => theme.id === id) ?? null;
}

function parseSeed(value: unknown, mode: ThemeMode): ThemeSeed | null {
  if (!isRecord(value)) return null;
  const seed: Partial<Record<(typeof SEED_ROLES)[number], HexColor>> = {};
  for (const role of SEED_ROLES) {
    if (value[role] === undefined || value[role] === null) continue;
    const color = normalizeHex(value[role]);
    if (!color) return null;
    seed[role] = color;
  }
  const { background, accent } = seed;
  if (!background || !accent) return null;
  if (isDarkColor(background) !== (mode === "dark")) return null;
  return { ...seed, background, accent };
}

/** Null for a theme the web would skip as well. */
function parseTheme(value: unknown): Theme | null {
  if (!isRecord(value)) return null;
  const { id, name } = value;
  if (typeof id !== "string" || typeof name !== "string" || !name) return null;
  const light =
    value.light == null ? undefined : parseSeed(value.light, "light");
  const dark = value.dark == null ? undefined : parseSeed(value.dark, "dark");
  if (light === null || dark === null) return null;
  if (light) return { id, name, light, ...(dark && { dark }) };
  return dark ? { id, name, dark } : null;
}

/** Null when it isn't a theme document, or is of another version. */
export function parseThemeDocument(value: unknown): ThemeDocument | null {
  if (!isRecord(value) || value.version !== DOCUMENT_VERSION) return null;
  const { document: defaults } = DEFAULT_THEME_SETTINGS;
  const themes: Theme[] = [];
  for (const item of Array.isArray(value.themes) ? value.themes : []) {
    const theme = parseTheme(item);
    if (theme && !findTheme(theme.id, themes)) themes.push(theme);
  }
  const { themeId } = value;
  return {
    version: DOCUMENT_VERSION,
    themeId:
      typeof themeId === "string" && findTheme(themeId, themes)
        ? themeId
        : defaults.themeId,
    appearance: findAppearance(value.appearance) ?? defaults.appearance,
    matchArtwork: value.matchArtwork === true,
    themes,
  };
}

/**
 * What the phone stored for an account. Versions before themes stored only
 * the appearance, as a bare word.
 */
export function parseThemeSettings(raw: string | null): ThemeSettings | null {
  if (!raw) return null;
  const appearance = findAppearance(raw);
  if (appearance) {
    return {
      ...DEFAULT_THEME_SETTINGS,
      document: { ...DEFAULT_THEME_SETTINGS.document, appearance },
    };
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const document = parseThemeDocument(value.document);
  if (!document) return null;
  return {
    document,
    accent: normalizeHex(value.accent),
    syncs: value.syncs !== false,
    unsent: parseUnsent(value.unsent),
  };
}

function parseUnsent(value: unknown): Partial<ThemeChoices> {
  if (!isRecord(value)) return {};
  const appearance = findAppearance(value.appearance);
  return {
    ...(typeof value.themeId === "string" && { themeId: value.themeId }),
    ...(appearance && { appearance }),
    ...(typeof value.matchArtwork === "boolean" && {
      matchArtwork: value.matchArtwork,
    }),
  };
}

export function choicesOf({
  themeId,
  appearance,
  matchArtwork,
}: ThemeDocument): ThemeChoices {
  return { themeId, appearance, matchArtwork };
}

/**
 * One account's theme to start another from. Custom themes are each account's
 * own, so only the one in use comes along.
 */
export function forAnotherAccount(settings: ThemeSettings): ThemeSettings {
  const { document } = settings;
  return {
    ...settings,
    unsent: {},
    document: {
      ...document,
      themes: document.themes.filter(({ id }) => id === document.themeId),
    },
  };
}

/**
 * `document` with this phone's choices on it. A custom theme it picks that
 * `document` lacks comes along from `custom`.
 */
export function withChoices(
  document: ThemeDocument,
  choices: Partial<ThemeChoices>,
  custom: readonly Theme[],
): ThemeDocument {
  const next = { ...document, ...choices };
  if (findTheme(next.themeId, document.themes)) return next;
  const picked = custom.find((theme) => theme.id === next.themeId);
  return picked && document.themes.length < MAX_CUSTOM_THEMES
    ? { ...next, themes: [...document.themes, picked] }
    : { ...next, themeId: document.themeId };
}
