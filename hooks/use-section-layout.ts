import { useCallback, useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/contexts/auth-context";
import { activeAccountId, userKey } from "@/lib/account-scope";
import { createListeners } from "@/lib/listeners";
import { onLayoutsCopied, settingsChanged } from "@/lib/settings-sync";

/** One row of a layout: what it shows, and whether it's on. */
type LayoutEntry = { id: string; enabled: boolean };

type PageSection = LayoutEntry & { label: string };

/**
 * Reads a stored layout. Unknown and repeated ids are dropped, and a section
 * added since it was saved joins after its default neighbor, turned on.
 * `merged` names the section old ids became: it takes the first one's place,
 * and shows if any of them did.
 */
function normalizeSections<Section extends PageSection>(
  storedLayout: unknown,
  defaults: readonly Section[],
  merged: ReadonlyMap<string, string>,
): Section[] {
  if (!Array.isArray(storedLayout))
    return defaults.map((section) => ({ ...section }));
  const remaining = new Map<unknown, Section>(
    defaults.map((section) => [section.id, section]),
  );
  const sections: Section[] = [];
  for (const raw of storedLayout) {
    if (!raw || typeof raw !== "object") continue;
    const { id: storedId, enabled: storedEnabled } = raw as Record<
      string,
      unknown
    >;
    const enabled = typeof storedEnabled === "boolean" ? storedEnabled : true;
    const mergedInto =
      typeof storedId === "string" ? merged.get(storedId) : undefined;
    const id = mergedInto ?? storedId;
    const section = remaining.get(id);
    if (!section) {
      const placed = mergedInto
        ? sections.find((other) => other.id === mergedInto)
        : undefined;
      if (placed && enabled) placed.enabled = true;
      continue;
    }
    remaining.delete(id);
    sections.push({ ...section, enabled });
  }
  defaults.forEach((section, index) => {
    if (!remaining.has(section.id)) return;
    const neighborId = defaults[index - 1]?.id;
    const at = sections.findIndex((placed) => placed.id === neighborId);
    sections.splice(at + 1, 0, { ...section });
  });
  return sections;
}

/**
 * A layout each account keeps on the phone. The screens showing it share the
 * store, so a save in Settings reaches them all. `read` turns what's stored
 * into the layout, and gives the default when nothing is.
 */
export function createLayoutStore<Entry extends LayoutEntry>(
  keyPrefix: string,
  read: (stored: unknown) => Entry[],
) {
  const loaded = new Map<string, Entry[]>();
  const reading = new Set<string>();
  const listeners = createListeners();

  onLayoutsCopied((keys) => keys.forEach((key) => loaded.delete(key)));

  return {
    defaultLayout: read(null),
    keyFor: (userId: number | null) => userKey(keyPrefix, userId),
    get: (key: string) => loaded.get(key),
    subscribe: listeners.add,
    load: (key: string) => {
      if (loaded.has(key) || reading.has(key)) return;
      reading.add(key);
      void AsyncStorage.getItem(key)
        .then((raw) => read(raw ? JSON.parse(raw) : null))
        .catch(() => read(null))
        .then((stored) => {
          reading.delete(key);
          // A save made before the read finished is newer than what was read.
          if (!loaded.has(key)) loaded.set(key, stored);
          listeners.emit();
        });
    },
    save: async (key: string, next: Entry[]) => {
      const account = activeAccountId();
      const entries = next.map(({ id, enabled }) => ({ id, enabled }));
      await AsyncStorage.setItem(key, JSON.stringify(entries));
      loaded.set(key, next);
      listeners.emit();
      settingsChanged(account);
    },
  };
}

/** One page's section layout for each account, in `defaults` until saved. */
export function createSectionLayoutStore<Section extends PageSection>(
  keyPrefix: string,
  defaults: readonly Section[],
  merged: ReadonlyMap<string, string> = new Map(),
) {
  return createLayoutStore(keyPrefix, (stored) =>
    normalizeSections(stored, defaults, merged),
  );
}

type LayoutStore<Entry extends LayoutEntry> = ReturnType<
  typeof createLayoutStore<Entry>
>;

/** The signed-in account's layout from a store, in its default until read. */
export function useSectionLayout<Entry extends LayoutEntry>(
  store: LayoutStore<Entry>,
) {
  const { user } = useAuth();
  const key = store.keyFor(user?.id ?? null);
  const stored = useSyncExternalStore(store.subscribe, () => store.get(key));

  useEffect(() => store.load(key), [store, key]);

  const saveLayout = useCallback(
    (next: Entry[]) => store.save(key, next),
    [store, key],
  );

  return {
    sections: stored ?? store.defaultLayout,
    hydrated: stored !== undefined,
    saveLayout,
  };
}
