import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, type ListViewToken } from "react-native";

/**
 * How long the list has to keep still before the rows on screen get their
 * menus. A fling changes the rows on screen faster than this, so it mounts
 * none on the way.
 */
const ROW_MENU_SETTLE_MS = 250;

/** A dozen menus mounting at once hold up their frame, so they come in twos. */
const MENUS_PER_FRAME = 2;

export type RowMenuGate = ReturnType<typeof createRowMenuGate>;

/**
 * For a list whose rows hold native menus. By default it keeps about ten
 * screens of rows mounted on each side, which an 800-song import or queue
 * fills.
 */
export const LIST_WINDOW = {
  windowSize: 5,
  initialNumToRender: 14,
  maxToRenderPerBatch: 8,
};

/**
 * Holds back each row's native ⋯ menu (see RowMenu's `ready`) until the row
 * has come to rest on screen. The list passes `onViewableItemsChanged` and
 * `viewabilityConfig`, and each row reads `useRowMenuReady` by its list key.
 * While a screen reader runs, every row has its menu: a stand-in that turns
 * into the real menu would move the reader's focus.
 */
export function useRowMenuGate(): RowMenuGate {
  const [gate] = useState(createRowMenuGate);
  useEffect(() => gate.cancel, [gate]);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live) gate.setScreenReader(on);
    });
    const listener = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      gate.setScreenReader,
    );
    return () => {
      live = false;
      listener.remove();
    };
  }, [gate]);
  return gate;
}

/**
 * Whether the row under `key` mounts its menu yet, and `mountNow` for a press
 * on its button before then.
 */
export function useRowMenuReady(gate: RowMenuGate, key: string) {
  // Readiness belongs to this row, not its key. The list draws a moved row
  // again as a new one, which waits for the list to settle again instead of
  // mounting a menu that its key's old row is about to take down.
  const [row] = useState(() => ({}));
  const subscribe = useCallback(
    (onReady: () => void) => gate.subscribe(key, row, onReady),
    [gate, key, row],
  );
  const ready = useSyncExternalStore(subscribe, () => gate.isReady(row));
  const mountNow = useCallback(() => gate.mountNow(key), [gate, key]);
  return { ready, mountNow };
}

type Row = { row: object; onReady: () => void };

function createRowMenuGate() {
  const ready = new WeakSet<object>();
  const rows = new Map<string, Row>();
  let onScreen = new Set<string>();
  let screenReader = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame: number | undefined;

  const mount = ({ row, onReady }: Row) => {
    ready.add(row);
    onReady();
  };
  // From the top of the screen down, until the list moves again.
  const mountSome = () => {
    timer = undefined;
    frame = undefined;
    let mounted = 0;
    for (const key of onScreen) {
      const entry = rows.get(key);
      if (!entry || ready.has(entry.row)) continue;
      if (mounted === MENUS_PER_FRAME) {
        frame = requestAnimationFrame(mountSome);
        return;
      }
      mount(entry);
      mounted += 1;
    }
  };
  const stop = () => {
    clearTimeout(timer);
    if (frame !== undefined) cancelAnimationFrame(frame);
    timer = undefined;
    frame = undefined;
  };
  const restart = () => {
    stop();
    timer = setTimeout(mountSome, ROW_MENU_SETTLE_MS);
  };

  return {
    /** For the list: it reports the rows on screen as they change. */
    onViewableItemsChanged: ({
      viewableItems,
    }: {
      viewableItems: ListViewToken[];
    }) => {
      onScreen = new Set(viewableItems.map((token) => token.key));
      restart();
    },
    // Any part of a row showing counts, so a row half under a bar gets one.
    viewabilityConfig: { itemVisiblePercentThreshold: 1 },
    subscribe: (key: string, row: object, onReady: () => void) => {
      const entry = { row, onReady };
      rows.set(key, entry);
      if (screenReader) ready.add(row);
      // A row the list draws again in place, as after a drag, leaves the rows
      // on screen as they were, so nothing else would bring its menu back.
      else if (onScreen.has(key) && !ready.has(row)) restart();
      return () => {
        if (rows.get(key) === entry) rows.delete(key);
      };
    },
    isReady: (row: object) => screenReader || ready.has(row),
    mountNow: (key: string) => {
      const entry = rows.get(key);
      if (entry && !ready.has(entry.row)) mount(entry);
    },
    setScreenReader: (on: boolean) => {
      screenReader = on;
      if (!on) return;
      for (const entry of rows.values()) {
        if (!ready.has(entry.row)) mount(entry);
      }
    },
    cancel: stop,
  };
}
