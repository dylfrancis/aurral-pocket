import type { Href } from "expo-router";
import type {
  NavigationState,
  PartialState,
} from "expo-router/react-navigation";
import { TAB_GROUPS } from "@/lib/tab-bar";

type State = NavigationState | PartialState<NavigationState>;

function childState(state: State | undefined, name: string) {
  return state?.routes.find((route) => route.name === name)?.state as
    State | undefined;
}

/**
 * The stack that holds the tabs, with Settings and the full player over them.
 * Expo Router's own root route sits above it.
 */
function appStack(root: State | undefined): State | undefined {
  if (!root) return undefined;
  const app = childState(root, "(app)");
  if (app) return app;
  for (const route of root.routes) {
    const found = appStack(route.state as State | undefined);
    if (found) return found;
  }
  return undefined;
}

/**
 * The tab that is showing, or would show under Settings and the full player:
 * its route group, such as "(library)".
 */
export function shownTabGroup(root: State | undefined): string {
  const tabs = childState(appStack(root), "(tabs)");
  const route = tabs?.routes[tabs.index ?? 0];
  return route?.name ?? TAB_GROUPS.library;
}

/**
 * The key of the stack Settings or the full player sits in, while one of them
 * is over the tabs. Null when the tabs are on top.
 */
export function overlaidStackKey(root: State | undefined): string | null {
  const app = appStack(root);
  if (!app?.key) return null;
  const top = app.routes[app.index ?? app.routes.length - 1];
  return top && top.name !== "(tabs)" ? app.key : null;
}

/** A page as a bare path, which opens in the tab it's pushed from. */
export type PageHref = { pathname: string; params: Record<string, string> };

/**
 * A page the tab `group` has, in that tab. A bare path from above the tabs
 * would resolve into the first group that has the route.
 */
export function inTab(group: string, href: PageHref): Href {
  const path = href.pathname === "/" ? "" : href.pathname;
  return {
    pathname: `/(app)/(tabs)/${group}${path}`,
    params: href.params,
  } as Href;
}
