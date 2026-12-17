import { useDeferredValue, type ReactNode } from "react";
import { useIsFocused } from "expo-router/react-navigation";
import { PageLook, TabLook } from "@/hooks/use-colors";
import { useLook } from "@/lib/theme/store";

// Every tab stays mounted, so each song in Immersive mode would redraw them
// all before the new colors show. What's on screen changes at once. The rest
// follows in a render that gives way to touches.
function useLookOnceShown() {
  const isShown = useIsFocused();
  const current = useLook();
  const late = useDeferredValue(current);
  return isShown ? current : late;
}

/** For all of a tab: its headers, and the mini player where it's docked. */
export function TabColors({ children }: { children: ReactNode }) {
  return <TabLook value={useLookOnceShown()}>{children}</TabLook>;
}

/** For one page of a tab's stack. */
export function PageColors({ children }: { children: ReactNode }) {
  return <PageLook value={useLookOnceShown()}>{children}</PageLook>;
}
