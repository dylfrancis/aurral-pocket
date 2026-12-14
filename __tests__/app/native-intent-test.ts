const mockPayloads = jest.fn();
const mockClearPayloads = jest.fn();
jest.mock("expo-sharing", () => ({
  getSharedPayloads: () => mockPayloads(),
  clearSharedPayloads: () => mockClearPayloads(),
}));
const mockConsumeLaunchLink = jest.fn();
jest.mock("@/modules/link-settings", () => ({
  __esModule: true,
  default: { consumeLaunchLink: (url: string) => mockConsumeLaunchLink(url) },
}));

import { act, renderHook } from "@testing-library/react-native";
import { redirectSystemPath } from "@/app/+native-intent";
import { closeLink, showLink, useWaitingLink } from "@/lib/link-inbox";

const SPOTIFY_ALBUM = "https://open.spotify.com/album/2nLOHgzXzwFEpl62zAgCEC";

describe("redirectSystemPath", () => {
  // Each test starts with no link waiting or open.
  afterEach(async () => {
    const { result } = await renderHook(() => useWaitingLink());
    const link = result.current;
    if (!link) return;
    await act(async () => {
      showLink(link.id);
      closeLink(link.id);
    });
  });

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
    expect(mockConsumeLaunchLink).toHaveBeenCalledWith(SPOTIFY_ALBUM);
  });

  it("takes a link that arrives twice while it's waiting or open once, and again after", async () => {
    const { result } = await renderHook(() => useWaitingLink());
    await act(async () => {
      redirectSystemPath({ path: SPOTIFY_ALBUM });
    });
    const first = result.current!;
    await act(async () => {
      redirectSystemPath({ path: SPOTIFY_ALBUM });
    });
    expect(result.current).toBe(first);

    await act(async () => {
      showLink(first.id);
      redirectSystemPath({ path: SPOTIFY_ALBUM });
    });
    expect(result.current).toBeNull();

    await act(async () => {
      closeLink(first.id);
      redirectSystemPath({ path: SPOTIFY_ALBUM });
    });
    expect(result.current?.id).toBeGreaterThan(first.id);
  });

  it("reads a share's link and clears the share, so the next can't repeat it", async () => {
    mockPayloads.mockReturnValue([
      { shareType: "text", value: `Listen on Spotify: ${SPOTIFY_ALBUM}` },
    ]);
    const { result } = await renderHook(() => useWaitingLink());

    await act(async () => {
      expect(
        redirectSystemPath({ path: "aurralpocket://expo-sharing" }),
      ).toBeNull();
    });
    expect(result.current).toMatchObject({ url: SPOTIFY_ALBUM });
    expect(mockClearPayloads).toHaveBeenCalled();
    expect(mockConsumeLaunchLink).toHaveBeenCalledWith(
      "aurralpocket://expo-sharing",
    );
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
