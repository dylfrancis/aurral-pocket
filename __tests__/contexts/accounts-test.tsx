jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@/lib/tailscale", () => ({
  isTailscaleAvailable: true,
  isGatewayRunning: () => false,
  startGateway: jest.fn(() => Promise.resolve("http://127.0.0.1:47862")),
  forgetGateway: jest.fn(() => Promise.resolve()),
  gatewayUrlFor: jest.fn(() => null),
  onBackOnTailnet: () => () => {},
  signInWhenAsked: jest.fn(() => () => {}),
  stopGateway: jest.fn(() => Promise.resolve()),
}));

import { useEffect } from "react";
import { act, render } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { fetch } from "expo/fetch";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import { useLogin } from "@/hooks/auth/use-login";
import { useAccounts, type SavedAccount } from "@/lib/accounts";
import { getAuthToken, getServerUrl, setAuthToken } from "@/lib/api/client";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  getPlaybackSettings,
  playbackSettingsWritten,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import { queryClient } from "@/lib/query-client";
import {
  copySettings,
  setSettingsSync,
  settingsCopied,
} from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import type { ClientCertificate } from "@/lib/client-certificates";
import { forgetGateway, startGateway } from "@/lib/tailscale";
import { DEFAULT_THEME_SETTINGS } from "@/lib/theme/document";
import { getThemeSettings, themeSettingsWritten } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";
import type { HealthResponse, User } from "@/lib/types/auth";
import { dawn, dusk } from "@/test-support/custom-themes";

const HOME = "https://home.example";
const FRIEND = "https://friend.example";
const mockFetch = fetch as jest.MockedFunction<typeof fetch>;
const mockSecureStore = SecureStore as jest.Mocked<typeof SecureStore>;
const secure = new Map<string, string>();

// Every server numbers its users from 1, so ids repeat between servers.
const ada: User = { id: 1, username: "ada", role: "admin", permissions: {} };
const bob: User = { id: 2, username: "bob", role: "user", permissions: {} };
const HEALTH = { authRequired: true } as HealthResponse;

let auth: ReturnType<typeof useAuth>;
let accounts: SavedAccount[];
let activeId: string;
let login: ReturnType<typeof useLogin>;

function Probe() {
  const nextAuth = useAuth();
  const nextAccounts = useAccounts();
  const nextLogin = useLogin();
  useEffect(() => {
    auth = nextAuth;
    ({ accounts, activeId } = nextAccounts);
    login = nextLogin;
  });
  return null;
}

/** A launch, which reads everything from storage again. */
async function launch() {
  setAuthToken(null);
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function connect(
  url: string,
  headers = {},
  tailscale: { node?: string } | null = null,
  certificate: ClientCertificate | null = null,
) {
  await act(() => auth.setServer(url, HEALTH, headers, tailscale, certificate));
}

async function addSignedIn(url: string, user: User, token: string) {
  await act(() => auth.addAccount());
  await connect(url);
  await act(() => auth.setAuth(token, user));
}

const names = () =>
  accounts.map(
    ({ username, serverUrl, signedIn }) =>
      `${username}@${serverUrl.slice(8, -8)}${signedIn ? "" : " (out)"}`,
  );

const activeName = () =>
  accounts.find((account) => account.id === activeId)?.username;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  secure.clear();
  mockSecureStore.getItemAsync.mockImplementation(
    async (key) => secure.get(key) ?? null,
  );
  mockSecureStore.setItemAsync.mockImplementation(async (key, value) => {
    secure.set(key, value);
  });
  mockSecureStore.deleteItemAsync.mockImplementation(async (key) => {
    secure.delete(key);
  });
  // No server answers, as when the phone is offline.
  mockFetch.mockRejectedValue(new Error("offline"));
  // An install from before there were accounts: one server, signed in.
  await AsyncStorage.setItem("server_url", HOME);
  secure.set("auth_token", "ada-home");
  secure.set("user_json", JSON.stringify(ada));
  secure.set("custom_headers", JSON.stringify({ "X-Proxy": "home-secret" }));
  await launch();
});

describe("switching", () => {
  it("opens the other server with its own token and headers, then comes back, offline too", async () => {
    expect(names()).toEqual(["ada@home"]);
    await addSignedIn(FRIEND, ada, "ada-friend");
    expect(names()).toEqual(["ada@home", "ada@friend"]);
    expect(getServerUrl()).toBe(FRIEND);
    expect(auth.customHeaders).toEqual({});

    await act(() => auth.switchAccount("1"));

    expect(getServerUrl()).toBe(HOME);
    expect(getAuthToken()).toBe("ada-home");
    expect(auth.customHeaders).toEqual({ "X-Proxy": "home-secret" });
    expect(auth.isSwitching).toBe(false);
  });

  it("opens the account that was open last at the next launch", async () => {
    await addSignedIn(FRIEND, ada, "ada-friend");

    await launch();

    expect(names()).toEqual(["ada@home", "ada@friend"]);
    expect(getAuthToken()).toBe("ada-friend");
  });

  it("keeps the queue of the account it leaves, and none of its data", async () => {
    await AsyncStorage.setItem("playback_queue", "home's queue");
    queryClient.setQueryData(["library"], "home's library");

    await addSignedIn(FRIEND, ada, "ada-friend");

    expect(await AsyncStorage.getItem("playback_queue")).toBe("home's queue");
    expect(queryClient.getQueryData(["library"])).toBeUndefined();
  });
});

describe("adding an account", () => {
  it("goes back to the account it was started from on Cancel, leaving nothing behind", async () => {
    await act(() => auth.addAccount());
    expect(getAuthToken()).toBeNull();
    await connect(FRIEND, { "X-Proxy": "friend-secret" });

    await act(() => auth.removeAccount());

    expect(names()).toEqual(["ada@home"]);
    expect(getAuthToken()).toBe("ada-home");
    expect([...secure.values()].join()).not.toContain("friend-secret");
  });

  it("launches into an account with a server when the app quits before one was entered", async () => {
    await act(() => auth.addAccount());

    await launch();

    expect(getAuthToken()).toBe("ada-home");
  });

  it("drops a sign-in that a slow server answers after Cancel", async () => {
    await act(() => auth.addAccount());
    await connect(FRIEND);
    let answer!: (response: unknown) => void;
    mockFetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve as typeof answer)),
    );
    let signingIn!: Promise<unknown>;
    await act(async () => {
      signingIn = login
        .mutateAsync({ username: "ada", password: "friend-password" })
        .catch(() => {});
    });
    await act(() => auth.removeAccount());

    await act(async () => {
      answer({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({ token: "ada-friend", user: ada }),
      });
      await signingIn;
    });

    expect(getAuthToken()).toBe("ada-home");
    expect(secure.get("auth_token")).toBe("ada-home");
  });

  it("finds nothing under its id that an earlier install left in the keychain", async () => {
    secure.set("auth_token.2", "stale-token");
    secure.set("saved_password.2", "stale-password");

    await act(() => auth.addAccount());
    await connect(FRIEND);

    expect(secure.has("auth_token.2")).toBe(false);
    expect(secure.has("saved_password.2")).toBe(false);
  });

  it("signs a user already here in again instead of listing them twice", async () => {
    await act(() => auth.clearAuth());
    expect(names()).toEqual(["ada@home (out)"]);
    await act(() => auth.addAccount());
    await connect(HOME, { "X-Proxy": "rotated-secret" });

    await act(() => auth.setAuth("ada-again", ada));

    expect(names()).toEqual(["ada@home"]);
    // The way the server was just reached works, and the old one may not.
    await launch();
    expect(getAuthToken()).toBe("ada-again");
    expect(auth.customHeaders).toEqual({ "X-Proxy": "rotated-secret" });
  });

  it("lists another user on the same server beside the one who signed out there", async () => {
    await act(() => auth.clearAuth());

    await act(() => auth.setAuth("bob-home", bob));

    expect(names()).toEqual(["ada@home (out)", "bob@home"]);
    expect(activeName()).toBe("bob");
    expect(auth.customHeaders).toEqual({ "X-Proxy": "home-secret" });
    // One server, so both keep their downloads in its one library.
    expect(new Set(accounts.map((account) => account.serverId)).size).toBe(1);
  });
});

describe("two servers at one address", () => {
  const TAILNET = "http://aurral-host:3001";

  it("keeps the same user on two tailnets as two accounts, each with its own node and downloads", async () => {
    for (const node of ["2", "3"]) {
      await act(() => auth.addAccount());
      await connect(TAILNET, {}, { node });
      await act(() => auth.setAuth(`ada-${node}`, ada));
    }

    const [, second, third] = accounts;
    expect([second.node, third.node]).toEqual(["2", "3"]);
    expect(second.serverId).not.toBe(third.serverId);
    await act(() => auth.switchAccount("2"));
    expect(getAuthToken()).toBe("ada-2");
  });

  it("never shares downloads between different users who each added the address", async () => {
    await addSignedIn(HOME, bob, "bob-elsewhere");

    const [first, second] = accounts;
    expect(second.serverId).not.toBe(first.serverId);
  });
});

describe("a server that asks for a client certificate", () => {
  const CERTIFICATE: ClientCertificate = {
    id: "ab12",
    name: "Ada's iPhone",
    expiresAt: Date.UTC(2027, 5, 1),
  };

  it("is reached through the gateway with it, back from another account and at launch", async () => {
    await act(() => auth.addAccount());
    await connect(FRIEND, {}, null, CERTIFICATE);
    await act(() => auth.setAuth("ada-friend", ada));
    await act(() => auth.switchAccount("1"));
    expect(getServerUrl()).toBe(HOME);
    jest.mocked(startGateway).mockClear();

    await act(() => auth.switchAccount("2"));
    await launch();

    expect(startGateway).toHaveBeenCalledTimes(2);
    expect(startGateway).toHaveBeenLastCalledWith(FRIEND, {
      tailscale: null,
      certificate: CERTIFICATE,
    });
    expect(getServerUrl()).toBe("http://127.0.0.1:47862");
    expect(auth.clientCertificate).toEqual(CERTIFICATE);
  });

  it("goes with the account another user signs in to at its sign-in screen", async () => {
    await act(() => auth.addAccount());
    await connect(FRIEND, {}, null, CERTIFICATE);
    await act(() => auth.setAuth("ada-friend", ada));
    await act(() => auth.clearAuth({ stay: true }));

    await act(() => auth.setAuth("bob-friend", bob));
    await launch();

    expect(activeName()).toBe("bob");
    expect(auth.clientCertificate).toEqual(CERTIFICATE);
    expect(startGateway).toHaveBeenLastCalledWith(FRIEND, {
      tailscale: null,
      certificate: CERTIFICATE,
    });
  });
});

describe("signing out", () => {
  it("opens the next signed-in account and keeps the one left, signed out", async () => {
    await addSignedIn(FRIEND, bob, "bob-friend");

    await act(() => auth.clearAuth());

    expect(names()).toEqual(["ada@home", "bob@friend (out)"]);
    expect(getAuthToken()).toBe("ada-home");
    expect(secure.has("auth_token.2")).toBe(false);
  });

  it("stays at the account's own sign-in screen after a password change", async () => {
    await addSignedIn(FRIEND, bob, "bob-friend");

    await act(() => auth.clearAuth({ stay: true }));

    expect(activeName()).toBe("bob");
    expect(getAuthToken()).toBeNull();
    expect(auth.serverUrl).toBe(FRIEND);
  });

  it("ends every other account's session on its own server, with its own headers", async () => {
    secure.set("saved_password", "ada-password");
    await addSignedIn(FRIEND, bob, "bob-friend");
    mockFetch.mockClear();

    await act(() => auth.clearOtherAuth());

    expect(names()).toEqual(["ada@home (out)", "bob@friend"]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(`${HOME}/api/auth/logout`, {
      method: "POST",
      headers: { "X-Proxy": "home-secret", Authorization: "Bearer ada-home" },
    });
    expect(secure.has("auth_token")).toBe(false);
    expect(secure.has("saved_password")).toBe(false);
  });
});

describe("settings", () => {
  const ADA_TABS = "tabBar:1";
  const BOB_TABS = "tabBar:2.2";

  /** Lets changes, and the copies that follow them, reach storage. */
  async function settle() {
    await playbackSettingsWritten();
    await themeSettingsWritten();
    await settingsCopied();
  }

  async function choose(appearance: "dark" | "light", queueLimit: number) {
    await act(async () => {
      chooseTheme({ appearance });
      setPlaybackSettings({ queueLimit });
      await settle();
    });
  }

  const chosen = () => [
    getThemeSettings().document.appearance,
    getPlaybackSettings().queueLimit,
  ];

  beforeEach(async () => {
    setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS);
    await choose("dark", 50);
    await AsyncStorage.setItem(ADA_TABS, "ada's tabs");
    await addSignedIn(FRIEND, bob, "bob-friend");
  });

  it("start from the account one was added from, then go their own way", async () => {
    expect(chosen()).toEqual(["dark", 50]);
    expect(await AsyncStorage.getItem(BOB_TABS)).toBeNull();

    await choose("light", 25);
    setPlaybackSettings({ wifiOnly: true });
    await act(() => auth.switchAccount("1"));

    expect(chosen()).toEqual(["dark", 50]);
    // It's about the phone, not the person.
    expect(getPlaybackSettings().wifiOnly).toBe(true);
    await act(() => auth.switchAccount("2"));
    expect(chosen()).toEqual(["light", 25]);
  });

  it("copy to the other accounts once, and no more", async () => {
    await choose("light", 25);
    await AsyncStorage.setItem(BOB_TABS, "bob's tabs");
    await act(() => copySettings());
    // Its server has another theme saved, so the copy is owed there.
    expect((await AppStorage.getAccountTheme("1"))?.unsent).toEqual({
      appearance: "light",
      matchArtwork: true,
      themeId: "aurral",
    });
    await choose("dark", 100);

    await act(() => auth.switchAccount("1"));

    expect(chosen()).toEqual(["light", 25]);
    expect(await AsyncStorage.getItem(ADA_TABS)).toBe("bob's tabs");
  });

  it("leave an account's custom themes with it, but for the one in use", async () => {
    await AppStorage.setAccountTheme(
      {
        ...DEFAULT_THEME_SETTINGS,
        document: {
          ...DEFAULT_THEME_SETTINGS.document,
          themeId: dusk.id,
          themes: [dusk, dawn],
        },
      },
      "2",
    );

    await act(() => copySettings());

    const copied = await AppStorage.getAccountTheme("1");
    expect(copied?.document).toMatchObject({
      themeId: dusk.id,
      themes: [dusk],
    });
  });

  it("follow a change in any account while synced, and stay put once it's off", async () => {
    await act(() => auth.switchAccount("1"));
    await act(async () => {
      setSettingsSync(true);
      await settle();
    });
    expect(await AsyncStorage.getItem(BOB_TABS)).toBe("ada's tabs");

    await act(() => auth.switchAccount("2"));
    await choose("light", 25);
    await act(() => auth.switchAccount("1"));
    expect(chosen()).toEqual(["light", 25]);

    await act(async () => setSettingsSync(false));
    await choose("dark", 100);
    await act(() => auth.switchAccount("2"));
    expect(chosen()).toEqual(["light", 25]);
  });

  it("reach an account added while synced, whose server is owed the Discover layout", async () => {
    await AsyncStorage.setItem("discoverLayout:1", "ada's Discover");
    await act(() => auth.switchAccount("1"));
    await act(async () => {
      setSettingsSync(true);
      await settle();
    });

    await addSignedIn("https://third.example", ada, "ada-third");

    expect(await AsyncStorage.getItem("tabBar:1.3")).toBe("ada's tabs");
    expect(await AsyncStorage.getItem("discoverLayout:1.3")).toBe(
      "ada's Discover",
    );
    expect(
      accounts.map(({ owesDiscoverLayout }) => !!owesDiscoverLayout),
    ).toEqual([false, true, true]);
  });

  it("stop syncing once only one account is left", async () => {
    await act(async () => setSettingsSync(true));
    await act(() => auth.removeAccount());

    await addSignedIn(FRIEND, bob, "bob-again");

    expect(await AsyncStorage.getItem("tabBar:2.3")).toBeNull();
  });
});

describe("removing an account", () => {
  it("leaves the tailnet only once no other account uses the node", async () => {
    await act(() => auth.addAccount());
    await connect("http://tailnet-host:3001", {}, { node: "2" });
    await act(() => auth.setAuth("ada-tailnet", ada));
    await act(() => auth.clearAuth({ stay: true }));
    await act(() => auth.setAuth("bob-tailnet", bob));

    await act(() => auth.removeAccount());
    expect(forgetGateway).not.toHaveBeenCalledWith({ node: "2" });

    await act(() => auth.switchAccount("2"));
    await act(() => auth.removeAccount());
    expect(forgetGateway).toHaveBeenCalledWith({ node: "2" });
    expect(names()).toEqual(["ada@home"]);
  });

  it("forgets every account after 30 days unopened", async () => {
    await addSignedIn(FRIEND, bob, "bob-friend");
    secure.set("last_active_at", String(Date.now() - 31 * 24 * 60 * 60 * 1000));

    await launch();

    expect(accounts).toEqual([]);
    expect([...secure.keys()]).toEqual([]);
    expect(auth.serverUrl).toBeNull();
  });
});
