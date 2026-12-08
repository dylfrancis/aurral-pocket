jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

jest.mock("@/hooks/auth/use-biometric-availability", () => ({
  useBiometricAvailability: jest.fn(() => null),
  authenticateWithBiometrics: jest.fn(),
}));

jest.mock("react-native-keyboard-controller", () => {
  const { View } = require("react-native");
  return { KeyboardAvoidingView: View };
});

jest.mock("react-native-safe-area-context", () => {
  const { View } = require("react-native");
  return { SafeAreaView: View };
});

jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock("react-native-webview", () => ({ WebView: () => null }));

import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetch } from "expo/fetch";
import { openAuthSessionAsync } from "expo-web-browser";
import { Alert, Text } from "react-native";
import LoginScreen from "@/app/(auth)/login";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import type { SavedAccount } from "@/lib/accounts";

const SERVER = "https://aurral.example.com";
const LOGOUT_URL = "https://idp.example.com/logout";
const SUSPENDED = "This account has been suspended or disabled";

const mockFetch = fetch as jest.MockedFunction<typeof fetch>;
const mockOpenAuthSession = openAuthSessionAsync as jest.Mock;

function jsonResponse(status: number, body: unknown): any {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: { get: () => null },
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

function ProviderLogout() {
  const { pendingOidcLogoutUrl } = useAuth();
  return <Text testID="provider-logout">{pendingOidcLogoutUrl ?? "none"}</Text>;
}

const HEALTH = {
  status: "ok",
  authRequired: true,
  onboardingRequired: false,
  oidcEnabled: true,
  oidcLogoutUrl: LOGOUT_URL,
};

/**
 * Answers each health request with the next of `answers`, then keeps giving
 * the last one. An answer can be a promise held open.
 */
async function renderLogin(
  answers: unknown[] = [jsonResponse(200, HEALTH)],
  accounts?: { activeId: string; accounts: SavedAccount[] },
) {
  let calls = 0;
  mockFetch.mockImplementation(async (url) =>
    String(url).endsWith("/auth/login")
      ? jsonResponse(403, { error: SUSPENDED })
      : answers[Math.min(calls++, answers.length - 1)],
  );
  await AsyncStorage.setItem("server_url", SERVER);
  if (accounts) {
    await AsyncStorage.setItem("accounts", JSON.stringify(accounts));
  }

  // gcTime keeps query and mutation timers from holding Jest open.
  const client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: 0, retry: 1, retryDelay: 0 },
      mutations: { gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <LoginScreen />
        <ProviderLogout />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  mockFetch.mockReset();
  mockOpenAuthSession.mockReset();
  await AsyncStorage.clear();
  await AsyncStorage.setItem("server_url.2", "https://friend.example");
});

describe("choosing how to sign in", () => {
  it("waits for the server, then offers SSO and the password form on request", async () => {
    let answer!: (response: unknown) => void;
    const { getByTestId, queryByPlaceholderText, findByTestId, getByText } =
      await renderLogin([new Promise((resolve) => (answer = resolve))]);

    expect(getByTestId("sign-in-methods-loading")).toBeTruthy();
    expect(queryByPlaceholderText("Username")).toBeNull();

    await act(async () => answer(jsonResponse(200, HEALTH)));
    await findByTestId("oidc-sign-in");
    expect(queryByPlaceholderText("Username")).toBeNull();

    await fireEvent.press(getByText("Sign in with a local account"));
    expect(queryByPlaceholderText("Username")).toBeTruthy();
    expect(queryByPlaceholderText("Password")).toBeTruthy();
    expect(getByTestId("oidc-sign-in")).toBeTruthy();
  });

  it("shows only the password form on a server without SSO", async () => {
    const { findByPlaceholderText, queryByTestId, queryByText } =
      await renderLogin([
        jsonResponse(200, {
          ...HEALTH,
          oidcEnabled: false,
          oidcLogoutUrl: null,
        }),
      ]);

    await findByPlaceholderText("Username");
    expect(queryByTestId("oidc-sign-in")).toBeNull();
    expect(queryByText("Sign in with a local account")).toBeNull();
  });

  it("falls back to the password form when health fails, and keeps it once a retry finds SSO", async () => {
    let answer!: (response: unknown) => void;
    const { findByPlaceholderText, findByTestId, getByPlaceholderText } =
      await renderLogin([
        jsonResponse(500, { error: "Internal Server Error" }),
        new Promise((resolve) => (answer = resolve)),
      ]);

    await findByPlaceholderText("Username");

    await act(async () => answer(jsonResponse(200, HEALTH)));
    await findByTestId("oidc-sign-in");
    expect(getByPlaceholderText("Username")).toBeTruthy();
  });
});

describe("signing in to a suspended account", () => {
  it("says so when the password is refused", async () => {
    const { findByText, getByPlaceholderText, getAllByText } =
      await renderLogin();

    await fireEvent.press(await findByText("Sign in with a local account"));
    await fireEvent.changeText(getByPlaceholderText("Username"), "ada");
    await fireEvent.changeText(getByPlaceholderText("Password"), "secret");
    // The screen's heading reads the same, and comes first.
    await fireEvent.press(getAllByText("Sign In")[1]);

    await findByText(SUSPENDED);
  });

  it("ends the provider's session when SSO is refused", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockOpenAuthSession.mockResolvedValue({
      type: "success",
      url: `aurralpocket://sso#error=${encodeURIComponent(SUSPENDED)}`,
    });
    const { findByTestId, getByTestId } = await renderLogin();
    const sso = await findByTestId("oidc-sign-in");

    await act(async () => {
      fireEvent.press(sso);
    });

    // Left open, the provider would sign this account straight back in, and no
    // other account could use SSO on this device.
    await waitFor(() =>
      expect(getByTestId("provider-logout").props.children).toBe(LOGOUT_URL),
    );
  });
});

describe("leaving the sign-in screen", () => {
  const home: SavedAccount = {
    id: "1",
    serverId: "1",
    serverUrl: SERVER,
    node: null,
    userId: 1,
    username: "ada",
    signedIn: false,
  };
  const friend: SavedAccount = {
    ...home,
    id: "2",
    serverId: "2",
    serverUrl: "https://friend.example",
  };

  it("keeps a known account, with its downloads, unless removing it is confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { findByText, getByText, queryByText } = await renderLogin(
      undefined,
      { activeId: "1", accounts: [home, friend] },
    );
    await findByText(SERVER);
    expect(queryByText("Change Server")).toBeNull();

    await fireEvent.press(getByText("Remove Account"));
    expect(getByText(SERVER)).toBeTruthy();

    const confirm = alert.mock.lastCall?.[2]?.find(
      ({ text }) => text === "Remove Account",
    );
    await act(async () => confirm?.onPress?.());
    await findByText(friend.serverUrl);
  });

  it("drops an account nobody signed in to on Cancel, without asking", async () => {
    const { findByText, getByText, queryByText } = await renderLogin(
      undefined,
      { activeId: "1", accounts: [{ ...home, isNew: true }, friend] },
    );
    await findByText(SERVER);
    expect(queryByText("Remove Account")).toBeNull();

    await fireEvent.press(getByText("Cancel"));

    await findByText(friend.serverUrl);
  });
});
