jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { AlbumTrackRow } from "@/components/library/AlbumTrackRow";
import { pickLimeAccent } from "@/test-support/accent";

describe("AlbumTrackRow", () => {
  // The accent itself can fall below 4.5:1 on the light background.
  it("tints the playing song's title in the accent's shade that reads as text", async () => {
    const { brandStrong } = pickLimeAccent("light");
    await render(<AlbumTrackRow leading={null} title="Airbag" active />);

    expect(StyleSheet.flatten(screen.getByText("Airbag").props.style)).toEqual(
      expect.objectContaining({ color: brandStrong }),
    );
  });
});
