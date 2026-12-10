import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { FIRST_ACCOUNT_ID, setActiveScope } from "@/lib/account-scope";
import { recordPlaylistPlay, usePlaylistPlays } from "@/lib/playlist-plays";
import { AppStorage } from "@/lib/storage";

// The store keeps each account's plays in memory for the whole run, so every
// test uses accounts of its own.

function openAccount(id: string) {
  setActiveScope({ accountId: id, serverId: id });
}

afterEach(() => openAccount(FIRST_ACCOUNT_ID));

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
