let mockTrack: { artwork: string } | null = null;
let mockNext: { artwork: string } | null = null;
jest.mock("@/lib/player/player", () => ({
  useCurrentTrack: () => mockTrack,
  useNextTrack: () => mockNext,
}));

const mockPrefetch = jest.fn((_uri: string) => Promise.resolve(true));
jest.mock("expo-image", () => ({
  Image: { prefetch: (uri: string) => mockPrefetch(uri) },
}));

const mockGetColors = jest.fn();
jest.mock("react-native-image-colors", () => ({
  getColors: (uri: string) => mockGetColors(uri),
}));

import type { ReactNode } from "react";
import { AppState } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  useFollowPlayingCover,
  usePlayingTint,
} from "@/hooks/player/use-playing-cover";
import { useColors } from "@/hooks/use-colors";
import type { HexColor } from "@/lib/color";
import { tintForScheme } from "@/lib/player/artwork-tint";
import { openAccountTheme } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";
import { Colors } from "@/test-support/colors";

const RED = "https://covers.example/red.jpg";
const BLUE = "https://covers.example/blue.jpg";
const GRAY = "https://covers.example/gray.jpg";
const COVERS: Record<string, HexColor> = {
  [RED]: "#e0402a",
  [BLUE]: "#58a6ff",
  [GRAY]: "#8a8c8a",
};
const THEME_ACCENT = Colors.light.brand;

const coverColors = (color: string) => ({
  platform: "ios",
  background: color,
  primary: color,
  secondary: color,
  detail: color,
});

const glowOf = (cover: string) => tintForScheme(COVERS[cover], "light");

/** Every pair of accent and glow that was drawn, in order. */
let drawn: { accent: string; glow: string }[];

async function renderColors() {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  return renderHook(
    () => {
      useFollowPlayingCover();
      const colors = { accent: useColors().brand, glow: usePlayingTint().tint };
      if (
        drawn.at(-1)?.accent !== colors.accent ||
        drawn.at(-1)?.glow !== colors.glow
      ) {
        drawn.push(colors);
      }
      return colors;
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await openAccountTheme();
  mockGetColors.mockImplementation(async (uri: string) =>
    coverColors(COVERS[uri]),
  );
  mockTrack = { artwork: RED };
  mockNext = null;
  drawn = [];
});

afterEach(() => {
  jest.useRealTimers();
  AppState.currentState = "background";
});

it("has the next song's cover and colors ready as the song changes, read after this one's", async () => {
  mockGetColors.mockClear();
  mockNext = { artwork: BLUE };
  const { result, rerender } = await renderColors();
  await waitFor(() => expect(mockPrefetch).toHaveBeenCalledWith(BLUE));
  expect(mockGetColors.mock.calls).toEqual([[RED], [BLUE]]);
  // Reading ahead changes nothing yet.
  expect(result.current.glow).toBe(glowOf(RED));

  mockTrack = mockNext;
  mockNext = null;
  await rerender({});

  expect(result.current.glow).toBe(glowOf(BLUE));
});

it("changes the accent and the glow in one step, holding the last cover's until the next is read", async () => {
  const { result, rerender } = await renderColors();
  const red = { accent: COVERS[RED], glow: glowOf(RED) };
  await waitFor(() => expect(result.current).toEqual(red));
  let answer!: (colors: unknown) => void;
  mockGetColors.mockReturnValueOnce(
    new Promise((resolve) => (answer = resolve)),
  );
  drawn = [];

  mockTrack = { artwork: BLUE };
  await rerender({});
  expect(result.current).toEqual(red);

  await act(async () => answer(coverColors(COVERS[BLUE])));
  await waitFor(() => expect(result.current.glow).toBe(glowOf(BLUE)));
  expect(drawn).toHaveLength(2);
});

it("follows the cover with the glow alone while Immersive mode is off", async () => {
  chooseTheme({ matchArtwork: false });
  const { result, rerender } = await renderColors();
  await waitFor(() => expect(result.current.glow).toBe(glowOf(RED)));

  mockTrack = { artwork: BLUE };
  await rerender({});
  await waitFor(() => expect(result.current.glow).toBe(glowOf(BLUE)));

  expect(new Set(drawn.map(({ accent }) => accent))).toEqual(
    new Set([THEME_ACCENT]),
  );
});

it("leaves the theme's accent for a gray cover, for no song, and when turned off", async () => {
  const { result, rerender } = await renderColors();
  await waitFor(() => expect(result.current.accent).toBe(COVERS[RED]));

  mockTrack = { artwork: GRAY };
  await rerender({});
  await waitFor(() => expect(result.current.accent).toBe(THEME_ACCENT));

  mockTrack = { artwork: RED };
  await rerender({});
  await waitFor(() => expect(result.current.accent).toBe(COVERS[RED]));
  mockTrack = null;
  await rerender({});
  expect(result.current.accent).toBe(THEME_ACCENT);

  mockTrack = { artwork: RED };
  await rerender({});
  await waitFor(() => expect(result.current.accent).toBe(COVERS[RED]));
  await act(async () => chooseTheme({ matchArtwork: false }));
  expect(result.current.accent).toBe(THEME_ACCENT);
});

describe("while the app is open", () => {
  const red = { accent: COVERS[RED], glow: glowOf(RED) };
  const pass = (ms: number) =>
    act(async () => jest.advanceTimersByTimeAsync(ms));

  /** Plays the red cover, then returns a skip to another, as the app is open. */
  async function playRed() {
    const { result, rerender } = await renderColors();
    await waitFor(() => expect(result.current.glow).toBe(glowOf(RED)));
    AppState.currentState = "active";
    jest.useFakeTimers();
    drawn = drawn.slice(-1);
    return async (cover: string) => {
      mockTrack = { artwork: cover };
      await rerender({});
    };
  }

  it("leaves a new song half a second before its colors follow", async () => {
    const skipTo = await playRed();

    await skipTo(BLUE);
    await pass(450);
    expect(drawn).toEqual([red]);

    await pass(100);
    expect(drawn).toHaveLength(2);
    expect(drawn[1].accent).not.toBe(red.accent);
    expect(drawn[1].glow).toBe(glowOf(BLUE));
  });

  it("never shows the colors of a song that's skipped through", async () => {
    const skipTo = await playRed();

    await skipTo(BLUE);
    await pass(300);
    await skipTo(GRAY);
    await pass(450);
    expect(drawn).toEqual([red]);

    await pass(100);

    expect(drawn).toEqual([red, { accent: THEME_ACCENT, glow: glowOf(GRAY) }]);
  });

  it("draws nothing for a skip there and back", async () => {
    const skipTo = await playRed();

    await skipTo(BLUE);
    await pass(300);
    await skipTo(RED);
    await pass(1000);

    expect(drawn).toEqual([red]);
  });

  it("changes the glow at once while Immersive mode is off", async () => {
    chooseTheme({ matchArtwork: false });
    const skipTo = await playRed();

    await skipTo(BLUE);
    await pass(50);

    expect(drawn).toEqual([
      { ...red, accent: THEME_ACCENT },
      { accent: THEME_ACCENT, glow: glowOf(BLUE) },
    ]);
  });
});
