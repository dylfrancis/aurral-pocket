import { useEffect, useRef } from "react";
import { useRouter, useSegments } from "expo-router";
import { TAB_GROUPS, tabHomeHref, type TabId } from "@/lib/tab-bar";

/**
 * The app opens on Discover's path, so a bar led by another tab moves to it
 * once. A link that opened the app elsewhere stays put.
 */
export function useOpenOnFirstTab(firstTab: TabId | undefined) {
  const router = useRouter();
  const segments = useSegments();
  const launchHandled = useRef(false);
  const atDiscoverHome =
    segments.length === 3 && segments[2] === TAB_GROUPS.discover;

  useEffect(() => {
    if (!firstTab || launchHandled.current) return;
    launchHandled.current = true;
    if (firstTab !== "discover" && atDiscoverHome) {
      router.navigate(tabHomeHref(firstTab));
    }
  }, [firstTab, atDiscoverHome, router]);
}
