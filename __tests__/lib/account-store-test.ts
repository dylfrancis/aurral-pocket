import AsyncStorage from "@react-native-async-storage/async-storage";
import { renderHook, waitFor } from "@testing-library/react-native";
import { FIRST_ACCOUNT_ID, setActiveScope } from "@/lib/account-scope";
import { createAccountStore, useAccountStore } from "@/lib/account-store";

// The store keeps each account's value in memory for the whole run, so every
// test uses accounts of its own.

type Names = readonly string[];
const NONE: Names = [];
const names = createAccountStore<Names>("names", NONE, (value) =>
  Array.isArray(value) ? value : NONE,
);
const add = (account: string, name: string) =>
  names.update(account, (current) => [...current, name]);

async function stored(account: string) {
  const raw = await AsyncStorage.getItem(`names.${account}`);
  return raw ? JSON.parse(raw) : null;
}

function openAccount(id: string) {
  setActiveScope({ accountId: id, serverId: id });
}

afterEach(() => openAccount(FIRST_ACCOUNT_ID));

it("keeps what's stored when a change comes before the read finishes", async () => {
  await AsyncStorage.setItem("names.21", JSON.stringify(["stored"]));

  await add("21", "new");

  expect(await stored("21")).toEqual(["stored", "new"]);
});

it("gives each reader the open account's value", async () => {
  await add("22", "Twenty-two");
  await add("23", "Twenty-three");
  openAccount("23");

  const { result } = await renderHook(() => useAccountStore(names));

  await waitFor(() => expect(result.current).toEqual(["Twenty-three"]));
});

it("never lets an older value land after a newer one", async () => {
  const setItem = AsyncStorage.setItem;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  // The first write stalls, as a slow disk can.
  const spy = jest
    .spyOn(AsyncStorage, "setItem")
    .mockImplementationOnce(async (key, value) => {
      await held;
      return setItem(key, value);
    });

  const first = add("24", "first");
  const second = add("24", "second");
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await Promise.all([first, second]);
  spy.mockRestore();

  expect(await stored("24")).toEqual(["first", "second"]);
});
