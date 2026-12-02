const mockAuth = { user: { id: 1 } as { id: number } | null };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => mockAuth,
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useTabBarLayout, useTabRootHref } from "@/hooks/use-tab-bar";
import type { TabBarEntry } from "@/lib/tab-bar";

// The hook keeps each account's bar for the session, so every test signs in
// as an account of its own.
let nextUserId = 100;
beforeEach(async () => {
  await AsyncStorage.clear();
  mockAuth.user = { id: nextUserId++ };
});

/** Holds the next storage read until the test lets it answer. */
function holdNextRead() {
  const getItem = AsyncStorage.getItem as jest.Mock;
  const read = getItem.getMockImplementation()!;
  let answer!: () => void;
  getItem.mockImplementationOnce(
    (key: string) =>
      new Promise((resolve) => {
        answer = () => resolve(read(key));
      }),
  );
  return () => answer();
}

const store = (entries: TabBarEntry[]) =>
  AsyncStorage.setItem(`tabBar:${mockAuth.user!.id}`, JSON.stringify(entries));

const FAVORITES_FIRST: TabBarEntry[] = [
  { id: "favorites", enabled: true },
  { id: "library", enabled: true },
  { id: "discover", enabled: false },
  { id: "flow", enabled: true },
  { id: "activity", enabled: false },
  { id: "playlists", enabled: false },
  { id: "recent", enabled: false },
  { id: "offline", enabled: false },
];

it("waits for the account's saved bar before saying it has one", async () => {
  await store(FAVORITES_FIRST);
  const answer = holdNextRead();
  const { result } = await renderHook(() => useTabBarLayout());

  expect(result.current.hydrated).toBe(false);
  await act(async () => answer());
  await waitFor(() => expect(result.current.hydrated).toBe(true));
  expect(result.current.entries).toEqual(FAVORITES_FIRST);
});

it("saves for the account and reaches every screen holding the bar", async () => {
  const editor = await renderHook(() => useTabBarLayout());
  const links = await renderHook(() => useTabRootHref());
  await waitFor(() => expect(editor.result.current.hydrated).toBe(true));
  expect(links.result.current("discover")).toBe("/(app)/(tabs)/(discover)");

  await act(() => editor.result.current.saveLayout(FAVORITES_FIRST));

  expect(
    JSON.parse(
      (await AsyncStorage.getItem(`tabBar:${mockAuth.user!.id}`)) ?? "null",
    ),
  ).toEqual(FAVORITES_FIRST);
  expect(links.result.current("discover")).toBe(
    "/(app)/(tabs)/(library)/discover",
  );
  expect(links.result.current("flow")).toBe("/(app)/(tabs)/(flow)");
});

it("keeps each account's bar apart", async () => {
  await store(FAVORITES_FIRST);
  const { result, rerender } = await renderHook(() => useTabBarLayout());
  await waitFor(() => expect(result.current.hydrated).toBe(true));

  mockAuth.user = { id: nextUserId++ };
  const answer = holdNextRead();
  await rerender({});
  expect(result.current.hydrated).toBe(false);

  await act(async () => answer());
  await waitFor(() => expect(result.current.hydrated).toBe(true));
  expect(result.current.entries[0]).toEqual({ id: "discover", enabled: true });
});
