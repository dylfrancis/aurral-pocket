const mockPayloads = jest.fn();
const mockClearPayloads = jest.fn();
jest.mock("expo-sharing", () => ({
  getSharedPayloads: () => mockPayloads(),
  clearSharedPayloads: () => mockClearPayloads(),
}));

import { act, renderHook } from "@testing-library/react-native";
import { redirectSystemPath } from "@/app/+native-intent";
import { useWaitingLink } from "@/lib/link-inbox";

const SPOTIFY_ALBUM = "https://open.spotify.com/album/2nLOHgzXzwFEpl62zAgCEC";

describe("redirectSystemPath", () => {
  it.each([
    "aurralpocket://sso#code=code-123",
    "aurralpocket://sso#error=OIDC%20login%20failed",
    "discord-1570436651749085264:/authorize/callback?code=code-123",
  ])("keeps the sign-in return %s off the router", (path) => {
    expect(redirectSystemPath({ path })).toBeNull();
  });

  it.each([
    "aurralpocket://album/42",
    "aurralpocket://ssofoo",
    "aurralpocket://expo-sharing-other",
    "https://example.com/album/1",
  ])("passes %s through", (path) => {
    expect(redirectSystemPath({ path })).toBe(path);
  });

  it("holds a streaming link Android hands over for the link sheet", async () => {
    const { result } = await renderHook(() => useWaitingLink());
    await act(async () => {
      expect(redirectSystemPath({ path: SPOTIFY_ALBUM })).toBeNull();
    });
    expect(result.current?.url).toBe(SPOTIFY_ALBUM);
  });

  it("reads a share's link and clears the share, so the next can't repeat it", async () => {
    mockPayloads.mockReturnValue([
      { shareType: "text", value: `Listen on Spotify: ${SPOTIFY_ALBUM}` },
    ]);
    const { result } = await renderHook(() => useWaitingLink());
    const before = result.current?.id ?? 0;

    await act(async () => {
      expect(
        redirectSystemPath({ path: "aurralpocket://expo-sharing" }),
      ).toBeNull();
    });
    expect(result.current).toEqual({ id: before + 1, url: SPOTIFY_ALBUM });
    expect(mockClearPayloads).toHaveBeenCalled();
  });

  it("clears a share it couldn't read, and holds it as unreadable", async () => {
    mockPayloads.mockImplementation(() => {
      throw new Error("App Group container unavailable");
    });
    mockClearPayloads.mockClear();
    const { result } = await renderHook(() => useWaitingLink());

    await act(async () => {
      redirectSystemPath({ path: "aurralpocket://expo-sharing" });
    });
    expect(result.current).toMatchObject({ url: null, unreadable: true });
    expect(mockClearPayloads).toHaveBeenCalled();
    mockPayloads.mockReset();
  });

  it("ignores a share's link coming back after the share was read", async () => {
    mockPayloads.mockReturnValue([
      { shareType: "text", value: `Listen on Spotify: ${SPOTIFY_ALBUM}` },
    ]);
    const { result } = await renderHook(() => useWaitingLink());
    await act(async () => {
      redirectSystemPath({ path: "aurralpocket://expo-sharing" });
    });
    const read = result.current;
    mockPayloads.mockReturnValue([]);
    mockClearPayloads.mockClear();

    // A reload, or the app's screens starting again, replays the link.
    await act(async () => {
      expect(
        redirectSystemPath({ path: "aurralpocket://expo-sharing" }),
      ).toBeNull();
    });
    expect(result.current).toBe(read);
    expect(mockClearPayloads).not.toHaveBeenCalled();
  });

  it("holds a share with no link, so the sheet can say so", async () => {
    mockPayloads.mockReturnValue([{ shareType: "text", value: "no link" }]);
    const { result } = await renderHook(() => useWaitingLink());

    await act(async () => {
      redirectSystemPath({ path: "aurralpocket://expo-sharing" });
    });
    expect(result.current?.url).toBeNull();
  });
});
