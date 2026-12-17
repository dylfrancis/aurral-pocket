import { activeAccount } from "@/lib/accounts";
import { currentSession } from "@/lib/api/client";
import { getMyTheme, updateMyTheme } from "@/lib/api/me";
import {
  choicesOf,
  parseThemeDocument,
  withChoices,
} from "@/lib/theme/document";
import { getThemeSettings, updateThemeSettings } from "@/lib/theme/store";
import type { ThemeChoices, ThemeDocument } from "@/lib/types/theme";

/**
 * Keeps the active account's theme the same here and on Aurral, where the web
 * reads and writes it too. Aurral stores the whole document at once, so a
 * change made here goes onto a fresh copy of it, and a custom theme the web
 * added meanwhile isn't lost. A change that can't be sent waits in `unsent`.
 */

let running: Promise<void> | null = null;
let runsAgain = false;

/** Never rejects. Called while one runs, it goes once more after it. */
export function syncTheme(): Promise<void> {
  if (running) {
    runsAgain = true;
    return running;
  }
  running = (async () => {
    do {
      runsAgain = false;
      await syncOnce().catch(() => {});
    } while (runsAgain);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Aurral keeps a theme only for a user, not for the server's own API key. */
function hasUser(): boolean {
  return (activeAccount()?.userId ?? 0) > 0;
}

async function syncOnce(): Promise<void> {
  if (!getThemeSettings().syncs || !hasUser()) return;
  const session = currentSession();
  const isStale = () =>
    currentSession() !== session || !getThemeSettings().syncs;

  const saved = (await getMyTheme()).theme;
  if (isStale()) return;
  // Read now, so a choice made while that loaded counts.
  const { document, unsent } = getThemeSettings();
  if (Object.keys(unsent).length === 0) {
    if (saved) showSaved(saved, {});
    return;
  }
  const { theme } = await updateMyTheme(
    saved ? withChoices(saved, unsent, document.themes) : document,
  );
  if (!isStale()) showSaved(theme, unsent);
}

/** Shows what Aurral has, under any choice made since `sent` left. */
function showSaved(
  saved: ThemeDocument,
  sent: Partial<ThemeChoices>,
  change: { syncs?: boolean } = {},
): void {
  const account = parseThemeDocument(saved);
  if (!account) return;
  const { document, unsent } = getThemeSettings();
  const keys = Object.keys(unsent) as (keyof ThemeChoices)[];
  const waiting: Partial<ThemeChoices> = Object.fromEntries(
    keys
      .filter((key) => unsent[key] !== sent[key])
      .map((key) => [key, unsent[key]]),
  );
  const next = withChoices(account, waiting, document.themes);
  const isSame = JSON.stringify(next) === JSON.stringify(document);
  const turnsOn = change.syncs !== undefined;
  if (isSame && keys.length === 0 && !turnsOn) return;
  updateThemeSettings(
    { document: isSame ? document : next, unsent: waiting, ...change },
    {
      // Custom themes are each account's own.
      copies:
        turnsOn ||
        JSON.stringify(choicesOf(next)) !== JSON.stringify(choicesOf(document)),
    },
  );
}

export function chooseTheme(change: Partial<ThemeChoices>): void {
  const { document, unsent, syncs } = getThemeSettings();
  updateThemeSettings({
    document: { ...document, ...change },
    unsent: syncs ? { ...unsent, ...change } : {},
  });
  void syncTheme();
}

/**
 * Starts following the account's theme, which replaces this phone's. An
 * account with none saved gets this phone's instead. Rejects, and changes
 * nothing, when Aurral can't be reached.
 */
export async function startThemeSync(): Promise<void> {
  const session = currentSession();
  const theme =
    (await getMyTheme()).theme ??
    (await updateMyTheme(getThemeSettings().document)).theme;
  if (currentSession() === session) showSaved(theme, {}, { syncs: true });
}

export function stopThemeSync(): void {
  updateThemeSettings({ syncs: false, unsent: {} });
}
