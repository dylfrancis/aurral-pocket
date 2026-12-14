import { useEffect, useState } from "react";
import { useRouter, useSegments } from "expo-router";
import { TAB_GROUPS, tabHomeHref, type TabId } from "@/lib/tab-bar";

/**
 * The app opens on Discover's path, so a bar led by another tab moves to it
 * once. A link that opened the app elsewhere stays put. Returns true while
 * that move is under way: the tab bar waits for it, because a bar mounted on
 * Discover's path shows Discover before it moves.
 */
export function useOpenOnFirstTab(firstTab: TabId | undefined) {
  const router = useRouter();
  const segments = useSegments();
  const [launchHandled, setLaunchHandled] = useState(false);
  const atDiscoverHome =
    segments.length === 3 && segments[2] === TAB_GROUPS.discover;
  const isMoving =
    !launchHandled &&
    firstTab !== undefined &&
    firstTab !== "discover" &&
    atDiscoverHome;
  if (!launchHandled && firstTab !== undefined && !isMoving) {
    setLaunchHandled(true);
  }

  useEffect(() => {
    if (isMoving) router.navigate(tabHomeHref(firstTab));
  }, [isMoving, firstTab, router]);

  return isMoving;
}
