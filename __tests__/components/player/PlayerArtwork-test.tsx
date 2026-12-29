jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  useIsOffline: () => mockOffline,
}));

jest.mock("expo-image", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    Image: (props: any) =>
      React.createElement(View, {
        testID: "player-artwork",
        source: props.source,
        onError: props.onError,
      }),
  };
});

import { fireEvent, render, screen } from "@testing-library/react-native";
import { PixelRatio } from "react-native";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";

const COVER_PATH = "/api/library/albums/12/cover?v=abc";
const MBID_IMAGE = "https://covers.example/rg-1.jpg";
const shownSource = () => screen.getByTestId("player-artwork").props.source;

beforeEach(() => {
  mockOffline = false;
  jest.spyOn(PixelRatio, "get").mockReturnValue(3);
  setBaseUrl("https://music.example");
  setAuthToken("secret");
});

afterEach(() => {
  setAuthToken(null);
});

describe("PlayerArtwork", () => {
  it("loads the server cover with the token in a header, not the URL", async () => {
    await render(
      <PlayerArtwork url={MBID_IMAGE} coverPath={COVER_PATH} size={40} />,
    );

    expect(shownSource()).toEqual({
      uri: "https://music.example/api/library/albums/12/cover?v=abc&w=128",
      headers: { Authorization: "Bearer secret" },
    });
  });

  it("falls back to the MBID image when the server has no cover", async () => {
    await render(
      <PlayerArtwork url={MBID_IMAGE} coverPath={COVER_PATH} size={40} />,
    );

    await fireEvent(screen.getByTestId("player-artwork"), "error");
    // The phone may hold it at full size with the server out of reach.
    expect(shownSource().uri).toBe(`https://music.example${COVER_PATH}`);
    await fireEvent(screen.getByTestId("player-artwork"), "error");

    expect(shownSource()).toEqual({ uri: MBID_IMAGE });
  });

  it("shows whichever size the phone holds with no connection, before the MBID image", async () => {
    mockOffline = true;
    await render(
      <PlayerArtwork url={MBID_IMAGE} coverPath={COVER_PATH} size={300} />,
    );

    const cover = `https://music.example${COVER_PATH}`;
    for (const uri of [cover, `${cover}&w=512`, `${cover}&w=256`]) {
      expect(shownSource().uri).toBe(uri);
      await fireEvent(screen.getByTestId("player-artwork"), "error");
    }
    expect(shownSource().uri).toBe(`${cover}&w=128`);
    await fireEvent(screen.getByTestId("player-artwork"), "error");
    expect(shownSource().uri).toBe(MBID_IMAGE);
  });

  it("shows the placeholder when the server has no cover and there is no image", async () => {
    await render(<PlayerArtwork url={null} coverPath={COVER_PATH} size={40} />);

    await fireEvent(screen.getByTestId("player-artwork"), "error");
    await fireEvent(screen.getByTestId("player-artwork"), "error");

    expect(screen.queryByTestId("player-artwork")).toBeNull();
  });
});
