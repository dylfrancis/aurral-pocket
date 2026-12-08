import { useCallback, useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/contexts/auth-context";
import { activeAccountId, userKey } from "@/lib/account-scope";
import { onLayoutsCopied, settingsChanged } from "@/lib/settings-sync";

type PageSection = { id: string; label: string; enabled: boolean };

/**
 * Reads a stored layout. Unknown and repeated ids are dropped, and a section
 * added since it was saved joins after its default neighbor, turned on.
 */
function normalizeSections<Section extends PageSection>(
  storedLayout: unknown,
  defaults: readonly Section[],
): Section[] {
  if (!Array.isArray(storedLayout))
    return defaults.map((section) => ({ ...section }));
  const remaining = new Map<unknown, Section>(
    defaults.map((section) => [section.id, section]),
  );
  const sections: Section[] = [];
  for (const raw of storedLayout) {
    if (!raw || typeof raw !== "object") continue;
    const { id, enabled } = raw as Record<string, unknown>;
    const section = remaining.get(id);
    if (!section) continue;
    remaining.delete(id);
    sections.push({
      ...section,
      enabled: typeof enabled === "boolean" ? enabled : true,
    });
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
 * One page's section layout for each account, kept on the phone. Its screens
 * share the store, so a save in Settings reaches them all.
 */
export function createSectionLayoutStore<Section extends PageSection>(
  keyPrefix: string,
  defaults: readonly Section[],
) {
  const loaded = new Map<string, Section[]>();
  const reading = new Set<string>();
  const listeners = new Set<() => void>();

  const notify = () => listeners.forEach((listener) => listener());
  onLayoutsCopied((keys) => keys.forEach((key) => loaded.delete(key)));

  return {
    defaultSections: normalizeSections(null, defaults),
    keyFor: (userId: number | null) => userKey(keyPrefix, userId),
    get: (key: string) => loaded.get(key),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: (key: string) => {
      if (loaded.has(key) || reading.has(key)) return;
      reading.add(key);
      void AsyncStorage.getItem(key)
        .then((raw) =>
          normalizeSections(raw ? JSON.parse(raw) : null, defaults),
        )
        .catch(() => normalizeSections(null, defaults))
        .then((stored) => {
          reading.delete(key);
          // A save made before the read finished is newer than what was read.
          if (!loaded.has(key)) loaded.set(key, stored);
          notify();
        });
    },
    save: async (key: string, next: Section[]) => {
      const account = activeAccountId();
      const entries = next.map(({ id, enabled }) => ({ id, enabled }));
      await AsyncStorage.setItem(key, JSON.stringify(entries));
      loaded.set(key, next);
      notify();
      settingsChanged(account);
    },
  };
}

type SectionLayoutStore<Section extends PageSection> = ReturnType<
  typeof createSectionLayoutStore<Section>
>;

/** The signed-in account's layout from a store, in its default until read. */
export function useSectionLayout<Section extends PageSection>(
  store: SectionLayoutStore<Section>,
) {
  const { user } = useAuth();
  const key = store.keyFor(user?.id ?? null);
  const stored = useSyncExternalStore(store.subscribe, () => store.get(key));

  useEffect(() => store.load(key), [store, key]);

  const saveLayout = useCallback(
    (next: Section[]) => store.save(key, next),
    [store, key],
  );

  return {
    sections: stored ?? store.defaultSections,
    hydrated: stored !== undefined,
    saveLayout,
  };
}
