let mockTrack: { artwork: string } | null = null;
jest.mock("@/lib/player/player", () => ({
  useCurrentTrack: () => mockTrack,
}));

const mockGetColors = jest.fn();
jest.mock("react-native-image-colors", () => ({
  getColors: (uri: string) => mockGetColors(uri),
}));

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useImmersiveArtwork } from "@/hooks/player/use-immersive-artwork";
import { useColors } from "@/hooks/use-colors";
import { openAccountTheme } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";
import { Colors } from "@/test-support/colors";

const RED = "https://covers.example/red.jpg";
const BLUE = "https://covers.example/blue.jpg";
const GRAY = "https://covers.example/gray.jpg";
const COVERS: Record<string, string> = {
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

async function renderAccent() {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  return renderHook(
    () => {
      useImmersiveArtwork();
      return useColors().brand;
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
});

it("follows the playing song's cover, holding the last color until the next is read", async () => {
  const { result, rerender } = await renderAccent();
  await waitFor(() => expect(result.current).toBe(COVERS[RED]));
  let answer!: (colors: unknown) => void;
  mockGetColors.mockReturnValueOnce(
    new Promise((resolve) => (answer = resolve)),
  );

  mockTrack = { artwork: BLUE };
  await rerender({});
  expect(result.current).toBe(COVERS[RED]);

  await act(async () => answer(coverColors("#1f5fd0")));
  await waitFor(() => expect(result.current).toBe("#1f5fd0"));
});

it("leaves the theme's accent for a gray cover, for no song, and when turned off", async () => {
  const { result, rerender } = await renderAccent();
  await waitFor(() => expect(result.current).toBe(COVERS[RED]));

  mockTrack = { artwork: GRAY };
  await rerender({});
  await waitFor(() => expect(result.current).toBe(THEME_ACCENT));

  mockTrack = { artwork: RED };
  await rerender({});
  await waitFor(() => expect(result.current).toBe(COVERS[RED]));
  mockTrack = null;
  await rerender({});
  expect(result.current).toBe(THEME_ACCENT);

  mockTrack = { artwork: RED };
  await rerender({});
  await waitFor(() => expect(result.current).toBe(COVERS[RED]));
  await act(async () => chooseTheme({ matchArtwork: false }));
  expect(result.current).toBe(THEME_ACCENT);
});
