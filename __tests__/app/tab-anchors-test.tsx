jest.mock("@/components/player/MiniPlayerHost", () => ({
  MiniPlayerHost: ({ children }: { children: React.ReactNode }) => children,
}));

import { join } from "node:path";
import React from "react";
import { router } from "expo-router";
import { act, renderRouter } from "expo-router/testing-library";
import { TABS_DIR, routesIn, tabGroups } from "@/test-support/tab-routes";

const Page = () => null;

/** Opens `url` in a tab as a link or a reload does, with nothing in its stack yet. */
function openByLink(tab: string, url: string) {
  const pages = routesIn(tab)
    .filter((file) => file !== "_layout.tsx")
    .map((file) => [file.replace(/\.tsx$/, ""), Page]);
  return renderRouter(
    {
      ...Object.fromEntries(pages),
      _layout: require(join(TABS_DIR, tab, "_layout")),
    },
    { initialUrl: url },
  );
}

// Without an anchor in the tab's layout, a page a link opens is the only
// screen in its stack, so Back has nowhere to go.
it.each(tabGroups())(
  "a link into %s keeps the tab's home beneath the page",
  async (tab) => {
    const app = await openByLink(tab, "/artist/1");
    expect(app.getPathname()).toBe("/artist/1");

    expect(router.canGoBack()).toBe(true);
    await act(async () => router.back());
    expect(app.getPathname()).toBe(tab === "(activity)" ? "/queue" : "/");
  },
);
