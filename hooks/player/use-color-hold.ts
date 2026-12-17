import { useCallback, useEffect, useRef } from "react";
import { holdColorChanges } from "@/lib/theme/fade";

/**
 * Has the app's colors wait to change while something here moves. Holding again
 * calls off a release that's on its way, and unmounting releases them.
 */
export function useColorHold() {
  const letGo = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hold = useCallback(() => {
    clearTimeout(timer.current);
    letGo.current = letGo.current ?? holdColorChanges();
  }, []);

  const release = useCallback(() => {
    clearTimeout(timer.current);
    letGo.current?.();
    letGo.current = null;
  }, []);

  const releaseAfter = useCallback(
    (delayMs: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(release, delayMs);
    },
    [release],
  );

  useEffect(() => release, [release]);

  return { hold, release, releaseAfter };
}
