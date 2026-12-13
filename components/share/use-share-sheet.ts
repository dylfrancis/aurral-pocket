import { useCallback, useState } from "react";
import type { ShareTarget } from "@/lib/share-links";

/** Kept apart from ShareSheet, so a page's test can stub the sheet and keep this. */
export function useShareSheet() {
  const [target, setTarget] = useState<ShareTarget | null>(null);
  const open = useCallback((next: ShareTarget) => setTarget(next), []);
  const close = useCallback(() => setTarget(null), []);
  return { target, open, close };
}
