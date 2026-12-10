import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { FIRST_ACCOUNT_ID, setActiveScope } from "@/lib/account-scope";
import { recordPlaylistPlay, usePlaylistPlays } from "@/lib/playlist-plays";
import { AppStorage } from "@/lib/storage";

// The store keeps each account's plays in memory for the whole run, so every
// test uses accounts of its own.

function openAccount(id: string) {
  setActiveScope({ accountId: id, serverId: id });
}

afterEach(() => openAccount(FIRST_ACCOUNT_ID));

it("keeps the plays already stored when a new one is recorded before the read finishes", async () => {
  await AsyncStorage.setItem("playlist_plays.5", JSON.stringify({ old: 100 }));

  await recordPlaylistPlay("new", "5");

  const stored = JSON.parse((await AsyncStorage.getItem("playlist_plays.5"))!);
  expect(Object.keys(stored).sort()).toEqual(["new", "old"]);
  expect(stored.old).toBe(100);
});

it("lists only the open account's plays", async () => {
  await recordPlaylistPlay("pl-1", "6");
  await recordPlaylistPlay("pl-2", "7");
  openAccount("7");

  const { result } = await renderHook(() => usePlaylistPlays());

  await waitFor(() => expect(Object.keys(result.current)).toEqual(["pl-2"]));
});

it("forgets a removed account's plays, so the next account given its id starts with none", async () => {
  await recordPlaylistPlay("pl-1", "8");

  await AppStorage.deleteAccount("8");
  openAccount("8");
  const { result } = await renderHook(() => usePlaylistPlays());
  // Lets the new read finish.
  await act(async () => {});

  expect(result.current).toEqual({});
  expect(await AsyncStorage.getItem("playlist_plays.8")).toBeNull();
});
