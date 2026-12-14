// The pills are SwiftUI or Compose. Each stands in as a tab named by its label.
jest.mock("@/components/ui/PillRow", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    PillRow: ({ items, selected, onSelect }: any) =>
      React.createElement(
        View,
        null,
        items.map((item: any) =>
          React.createElement(
            Pressable,
            {
              key: item.id,
              accessibilityRole: "tab",
              accessibilityLabel: item.label,
              accessibilityState: { selected: item.id === selected },
              onPress: () => onSelect(item.id),
            },
            React.createElement(Text, null, item.label),
          ),
        ),
      ),
  };
});

// The skeleton's shimmer needs Reanimated's native side.
jest.mock("@/components/artist/AlbumCategorySkeleton", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    AlbumCategorySkeleton: () =>
      React.createElement(View, { testID: "album-category-skeleton" }),
  };
});

import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { DiscographySection } from "@/components/artist/DiscographySection";
import {
  groupReleasesBySection,
  type ReleaseSection,
} from "@/lib/release-groups";
import type {
  Album,
  PrimaryReleaseType,
  ReleaseGroup,
} from "@/lib/types/library";

const album = (name: string) => ({ id: name, albumName: name }) as Album;

const release = (
  title: string,
  primary: PrimaryReleaseType = "Album",
  date = "2020-01-01",
): ReleaseGroup => ({
  id: title,
  title,
  "first-release-date": date,
  "primary-type": primary,
  "secondary-types": [],
});

type LibraryProp = Parameters<typeof DiscographySection>[0]["library"];

function library(
  albums: Album[],
  extra: Partial<NonNullable<LibraryProp>> = {},
): NonNullable<LibraryProp> {
  return {
    grouped: albums.length
      ? new Map<ReleaseSection, Album[]>([["albums", albums]])
      : new Map(),
    error: null,
    onRetry: jest.fn(),
    renderItem: (item) => <Text>{item.albumName}</Text>,
    ...extra,
  };
}

function renderSection({
  owned = null as NonNullable<LibraryProp> | null,
  others = [] as ReleaseGroup[],
  isLoading = false,
} = {}) {
  return render(
    <DiscographySection
      library={owned}
      notInLibrary={{
        grouped: groupReleasesBySection(others),
        renderItem: (rg) => <Text>{rg.title}</Text>,
      }}
      isLoading={isLoading}
    />,
  );
}

const pills = () =>
  screen.queryAllByRole("tab").map((tab) => tab.props.accessibilityLabel);

describe("DiscographySection", () => {
  it("offers both pills when a Library artist has owned and other releases, opening on the owned", async () => {
    await renderSection({
      owned: library([album("Owned Album")]),
      others: [release("Missing Album")],
    });

    expect(screen.getByText("Discography")).toBeTruthy();
    expect(pills()).toEqual(["In Library", "Not in Library"]);
    expect(screen.getByText("Owned Album")).toBeTruthy();
    expect(screen.queryByText("Missing Album")).toBeNull();

    await fireEvent.press(screen.getByRole("tab", { name: "Not in Library" }));

    expect(screen.getByText("Missing Album")).toBeTruthy();
    expect(screen.queryByText("Owned Album")).toBeNull();
  });

  it.each([
    [
      "everything is owned",
      { owned: library([album("Owned Album")]) },
      "In Library",
      "Owned Album",
    ],
    [
      "nothing is owned",
      { owned: library([]), others: [release("Missing Album")] },
      "Not in Library",
      "Missing Album",
    ],
  ])(
    "names the section by its only view when %s",
    async (_, props, title, shown) => {
      await renderSection(props);

      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText(shown)).toBeTruthy();
      expect(pills()).toEqual([]);
    },
  );

  it("keeps an artist outside the Library to one Discography, with no pills", async () => {
    await renderSection({ others: [release("Missing Album")] });

    expect(screen.getByText("Discography")).toBeTruthy();
    expect(screen.getByText("Missing Album")).toBeTruthy();
    expect(pills()).toEqual([]);
  });

  it("keeps the In Library pill when its albums fail to load, with Try Again", async () => {
    const owned = library([], { error: new Error("fail") });
    await renderSection({ owned, others: [release("Missing Album")] });

    expect(pills()).toEqual(["In Library", "Not in Library"]);
    await fireEvent.press(screen.getByText("Try Again"));
    expect(owned.onRetry).toHaveBeenCalledTimes(1);
  });

  it("lists EPs and singles in one row, after Albums and before Compilations", async () => {
    await renderSection({
      others: [
        { ...release("Hits"), "secondary-types": ["Compilation"] },
        release("Early EP", "EP", "2001-01-01"),
        release("Lead Single", "Single", "2022-01-01"),
        release("Studio"),
      ],
    });

    // Each row's title ends in its count.
    expect(
      screen
        .getAllByText(/^(Albums|Singles & EPs|Compilations|EPs|Singles)\s/)
        .map((label) => label.props.children[0]),
    ).toEqual(["Albums", "Singles & EPs", "Compilations"]);
    expect(
      screen
        .getAllByText(/^(Early EP|Lead Single)$/)
        .map((title) => title.props.children),
    ).toEqual(["Lead Single", "Early EP"]);
  });

  it("holds its place with a skeleton while it loads", async () => {
    await renderSection({
      owned: library([album("Owned Album")]),
      isLoading: true,
    });

    expect(screen.getByText("Discography")).toBeTruthy();
    expect(screen.getByTestId("album-category-skeleton")).toBeTruthy();
    expect(screen.queryByText("Owned Album")).toBeNull();
  });

  it("draws nothing for an artist outside the Library with no releases", async () => {
    await renderSection();

    expect(screen.toJSON()).toBeNull();
  });
});
