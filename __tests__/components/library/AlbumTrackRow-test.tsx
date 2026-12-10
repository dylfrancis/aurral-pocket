jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

import React from "react";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { AlbumTrackRow } from "@/components/library/AlbumTrackRow";
import { Colors } from "@/constants/theme";

describe("AlbumTrackRow", () => {
  // The lighter brand green falls below 4.5:1 on the light background.
  it("tints the playing song's title in the green that reads as text", async () => {
    await render(<AlbumTrackRow leading={null} title="Airbag" active />);

    expect(StyleSheet.flatten(screen.getByText("Airbag").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });
});
