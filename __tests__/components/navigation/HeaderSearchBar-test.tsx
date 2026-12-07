jest.mock("@/components/player/MiniPlayerHost", () => ({
  MiniPlayerHost: ({ children }: { children: React.ReactNode }) => children,
}));

import { readdirSync } from "fs";
import { join } from "path";
import React from "react";
import { Stack } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import DiscoverLayout from "@/app/(app)/(tabs)/(discover)/_layout";
import FlowLayout from "@/app/(app)/(tabs)/(flow)/_layout";
import LibraryLayout from "@/app/(app)/(tabs)/(library)/_layout";
import OfflineLayout from "@/app/(app)/(tabs)/(offline)/_layout";
import PlaylistsLayout from "@/app/(app)/(tabs)/(playlists)/_layout";
import SearchLayout from "@/app/(app)/(tabs)/(search)/_layout";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { TabStack } from "@/components/navigation/TabStack";
import { layoutSearchBar } from "@/constants/navigation";
import { IS_IOS } from "@/constants/platform";

const searchBars = () =>
  screen.container.queryAll((node) => node.type === "RNSSearchBar");
const placeholders = () => searchBars().map((bar) => bar.props.placeholder);

const LoadingPage = () => null;

/** Opens a page in its tab, with every screen still loading. */
function openLoadingPage(
  tab: string,
  layout: React.ComponentType,
  initialUrl: string,
) {
  const files = readdirSync(join(process.cwd(), "app/(app)/(tabs)", tab), {
    recursive: true,
    encoding: "utf8",
  });
  const pages = files
    .filter((file) => file.endsWith(".tsx") && file !== "_layout.tsx")
    .map((file) => [file.replace(/\.tsx$/, ""), LoadingPage]);
  return renderRouter(
    { ...Object.fromEntries(pages), _layout: layout },
    { initialUrl },
  );
}

describe("a page that is still loading", () => {
  // iOS moves a page down when its search bar joins the header late. Android
  // keeps search in the toolbar, so there the screen adds the bar.
  it.each([
    ["(library)", "/playlist/1", LibraryLayout, "Search this playlist"],
    ["(playlists)", "/playlist/1", PlaylistsLayout, "Search this playlist"],
    ["(offline)", "/playlist/1", OfflineLayout, "Search this playlist"],
    ["(search)", "/playlist/1", SearchLayout, "Search this playlist"],
    ["(library)", "/flow/1", LibraryLayout, "Search this flow"],
    ["(playlists)", "/flow/1", PlaylistsLayout, "Search this flow"],
    ["(flow)", "/flow/1", FlowLayout, "Search this flow"],
    ["(search)", "/flow/1", SearchLayout, "Search this flow"],
    ["(library)", "/nearby-shows", LibraryLayout, "Search artists or events"],
    ["(discover)", "/nearby-shows", DiscoverLayout, "Search artists or events"],
  ])(
    "already has its search bar on iOS: %s%s",
    async (tab, url, layout, placeholder) => {
      await openLoadingPage(tab, layout, url);

      expect(placeholders()).toEqual(IS_IOS ? [placeholder] : []);
    },
  );
});

describe("HeaderSearchBar", () => {
  const onChangeText = jest.fn();
  const SearchPage = () => <HeaderSearchBar onChangeText={onChangeText} />;

  it("gives the layout's bar the screen's handlers", async () => {
    const colors = { text: "#111", subtle: "#777" };
    await renderRouter({
      _layout: () => (
        <TabStack>
          <Stack.Screen
            name="index"
            options={layoutSearchBar("Search songs", colors)}
          />
        </TabStack>
      ),
      index: SearchPage,
    });

    expect(placeholders()).toEqual(["Search songs"]);
    const typed = { nativeEvent: { text: "a" } };
    await act(async () => searchBars()[0].props.onChangeText(typed));
    expect(onChangeText).toHaveBeenCalledWith(typed);
  });

  it("fails on a route whose layout declares no bar", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const open = async () => {
      await renderRouter({
        _layout: () => <TabStack>{null}</TabStack>,
        index: SearchPage,
      });
    };

    await expect(open()).rejects.toThrow("declares no search bar");
  });
});
