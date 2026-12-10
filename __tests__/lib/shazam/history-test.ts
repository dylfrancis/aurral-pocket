import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { FIRST_ACCOUNT_ID, setActiveScope } from "@/lib/account-scope";
import {
  clearShazamHistory,
  recordShazamMatch,
  useShazamHistory,
} from "@/lib/shazam/history";
import { AppStorage } from "@/lib/storage";
import type { ShazamMatch } from "@/modules/shazam";

// The store keeps each account's history in memory for the whole run, so
// every test uses accounts of its own.

function openAccount(id: string) {
  setActiveScope({ accountId: id, serverId: id });
}

function song(title: string, extra: Partial<ShazamMatch> = {}): ShazamMatch {
  return {
    title,
    artist: "Chappell Roan",
    album: null,
    artworkUrl: null,
    appleMusicUrl: null,
    isrc: null,
    shazamId: null,
    ...extra,
  };
}

async function stored(account: string) {
  const raw = await AsyncStorage.getItem(`shazam_history.${account}`);
  return raw ? JSON.parse(raw) : null;
}

const titles = (history: { match: ShazamMatch }[] | null) =>
  history?.map((entry) => entry.match.title);

afterEach(() => openAccount(FIRST_ACCOUNT_ID));

it("moves a song identified again to the top, in place of its older entry", async () => {
  await recordShazamMatch(song("Pink Pony Club", { shazamId: "1" }), "11");
  await recordShazamMatch(song("Good Luck, Babe!"), "11");
  // Tagged again from another release: a new Shazam id, the same song.
  await recordShazamMatch(
    song("Pink Pony Club", { shazamId: "2", album: "The Rise and Fall" }),
    "11",
  );

  const history = await stored("11");
  expect(titles(history)).toEqual(["Pink Pony Club", "Good Luck, Babe!"]);
  expect(history[0].match.album).toBe("The Rise and Fall");
});

it("keeps another version of a song as its own entry", async () => {
  await recordShazamMatch(song("Casual"), "12");
  await recordShazamMatch(song("Casual (Acoustic)"), "12");

  expect(titles(await stored("12"))).toEqual(["Casual (Acoustic)", "Casual"]);
});

it("keeps the songs already stored when one is recorded before the read finishes", async () => {
  await AsyncStorage.setItem(
    "shazam_history.13",
    JSON.stringify([{ match: song("Femininomenon"), identifiedAt: 100 }]),
  );

  await recordShazamMatch(song("Hot To Go!"), "13");

  expect(titles(await stored("13"))).toEqual(["Hot To Go!", "Femininomenon"]);
});

it("lists only the open account's songs", async () => {
  await recordShazamMatch(song("Naked in Manhattan"), "14");
  await recordShazamMatch(song("Red Wine Supernova"), "15");
  openAccount("15");

  const { result } = await renderHook(() => useShazamHistory());

  await waitFor(() =>
    expect(titles([...result.current.entries])).toEqual(["Red Wine Supernova"]),
  );
});

it("clears the list and its stored copy", async () => {
  await recordShazamMatch(song("Kaleidoscope"), "16");
  openAccount("16");
  const { result } = await renderHook(() => useShazamHistory());

  await act(() => clearShazamHistory());

  expect(result.current.entries).toEqual([]);
  expect(await stored("16")).toBeNull();
});

it("forgets a removed account's songs, so the next account given its id starts with none", async () => {
  await recordShazamMatch(song("My Kink Is Karma"), "17");

  await AppStorage.deleteAccount("17");
  openAccount("17");
  const { result } = await renderHook(() => useShazamHistory());
  // Lets the new read finish.
  await act(async () => {});

  expect(result.current).toEqual({ entries: [], isLoaded: true });
  expect(await stored("17")).toBeNull();
});
