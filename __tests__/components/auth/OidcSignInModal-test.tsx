jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaView: ({ children, ...props }: any) =>
      React.createElement(View, props, children),
  };
});

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

type WebViewProps = {
  source: { uri: string; headers?: Record<string, string> };
  originWhitelist: string[];
  onShouldStartLoadWithRequest: (request: { url: string }) => boolean;
  onNavigationStateChange: (navigation: { url: string }) => void;
  onError: (event: { nativeEvent: { url: string } }) => void;
};

let mockWebViewProps: WebViewProps | null = null;

jest.mock("react-native-webview", () => {
  const React = require("react");
  const { View } = require("react-native");

  function WebView(props: any) {
    mockWebViewProps = props;
    return React.createElement(View, { testID: props.testID });
  }

  return { __esModule: true, WebView, default: WebView };
});

jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }));

let mockGateway: string | null = null;
jest.mock("@/lib/tailscale", () => ({
  useGatewayUrl: () => mockGateway,
}));

import React from "react";
import { createHash } from "node:crypto";
import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { fetch } from "expo/fetch";
import { openAuthSessionAsync } from "expo-web-browser";
import { OidcSignInModal } from "@/components/auth/OidcSignInModal";
import { setBaseUrl, setCustomHeaders } from "@/lib/api/client";

const mockOpenAuthSession = openAuthSessionAsync as jest.Mock;
const mockFetch = fetch as jest.Mock;

const SERVER = "https://aurral.example.com";
const PROXY = { "CF-Access-Client-Secret": "s3cr3t" };
const APP_REDIRECT = "aurralpocket://sso#code=code-123";

const SESSION = {
  token: "t0ken",
  expiresAt: 1_700_000_000_000,
  user: { id: 7, username: "ada", role: "user", permissions: {} },
};

async function renderModal(
  overrides: Partial<React.ComponentProps<typeof OidcSignInModal>> = {},
) {
  const onSession = jest.fn();
  const onClose = jest.fn();
  const onAccountSuspended = jest.fn();
  const utils = await render(
    <OidcSignInModal
      visible
      serverUrl={SERVER}
      onClose={onClose}
      onSession={onSession}
      onAccountSuspended={onAccountSuspended}
      {...overrides}
    />,
  );
  return { ...utils, onSession, onClose, onAccountSuspended };
}

const base64url = (value: string) =>
  createHash("sha256").update(value).digest("base64url");

const serveExchange = (status: number, body: unknown) =>
  mockFetch.mockResolvedValue({
    ok: status < 400,
    status,
    statusText: "",
    text: async () => JSON.stringify(body),
    headers: { get: () => null },
  });

/** The exchange the app made: its URL, code, and whether the verifier fits. */
function exchangeMade(challengeUrl: string | undefined) {
  const [url, init] = mockFetch.mock.calls[0];
  const body = JSON.parse(init.body);
  const challenge = /[?&]code_challenge=([^&]+)/.exec(challengeUrl ?? "")?.[1];
  return {
    url,
    code: body.code,
    verifierFits: base64url(body.code_verifier) === challenge,
  };
}

beforeEach(() => {
  mockGateway = null;
  mockWebViewProps = null;
  mockOpenAuthSession.mockReset();
  mockFetch.mockReset();
  setBaseUrl(SERVER);
});

afterEach(() => {
  setBaseUrl("");
  setCustomHeaders({});
});

describe("OidcSignInModal in the auth browser", () => {
  const openedChallenge = (call: number) => {
    const [url] = mockOpenAuthSession.mock.calls[call];
    return /[?&]code_challenge=([^&]+)/.exec(url)?.[1];
  };

  const lastAlertButtons = () =>
    (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] as AlertButton[];

  beforeEach(() => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns to the app and trades the code with the verifier, not a cookie", async () => {
    mockOpenAuthSession.mockResolvedValue({
      type: "success",
      url: "aurralpocket://sso#code=code-123",
    });
    serveExchange(200, { linked: false, ...SESSION });

    const { onSession, queryByTestId } = await renderModal();

    expect(queryByTestId("oidc-webview")).toBeNull();
    const [url, redirect, options] = mockOpenAuthSession.mock.calls[0];
    expect(url).toMatch(
      new RegExp(
        `^${SERVER}/api/auth/oidc/login\\?app_redirect=aurralpocket%3A%2F%2Fsso&code_challenge=[\\w-]{43}$`,
      ),
    );
    expect(redirect).toBe("aurralpocket://sso");
    expect(options).toEqual({ preferEphemeralSession: true });

    const [exchangeUrl, init] = mockFetch.mock.calls[0];
    expect(exchangeUrl).toBe(`${SERVER}/api/auth/oidc/exchange`);
    const body = JSON.parse(init.body);
    expect(body.code).toBe("code-123");
    expect(base64url(body.code_verifier)).toBe(openedChallenge(0));
    expect(onSession).toHaveBeenCalledWith(SESSION);
  });

  it("closes quietly when the sheet is dismissed", async () => {
    mockOpenAuthSession.mockResolvedValue({ type: "cancel" });

    const { onClose } = await renderModal();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("offers a fresh attempt after a failed sign-in", async () => {
    mockOpenAuthSession.mockResolvedValue({
      type: "success",
      url: "aurralpocket://sso#error=OIDC%20login%20failed",
    });

    const { onAccountSuspended } = await renderModal();

    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't Sign In",
      "OIDC login failed",
      expect.any(Array),
      expect.anything(),
    );
    expect(onAccountSuspended).not.toHaveBeenCalled();

    const retry = lastAlertButtons().find((b) => b.text === "Try Again");
    await act(async () => {
      retry?.onPress?.();
    });
    expect(mockOpenAuthSession).toHaveBeenCalledTimes(2);
    expect(openedChallenge(1)).not.toBe(openedChallenge(0));
  });

  it("offers no retry to a suspended account", async () => {
    mockOpenAuthSession.mockResolvedValue({
      type: "success",
      url: "aurralpocket://sso#code=code-123",
    });
    serveExchange(403, {
      error: "This account has been suspended or disabled",
    });

    const { onAccountSuspended, onClose } = await renderModal();

    expect(onAccountSuspended).toHaveBeenCalledTimes(1);
    const buttons = lastAlertButtons();
    expect(buttons.map((b) => b.text)).toEqual(["OK"]);
    buttons[0].onPress?.();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("OidcSignInModal through the Tailscale gateway", () => {
  const TAILNET = "http://aurral-host:3002";
  const GATEWAY = "http://127.0.0.1:47862";
  const navigate = (url: string) =>
    mockWebViewProps?.onShouldStartLoadWithRequest({ url });

  beforeEach(() => {
    mockGateway = GATEWAY;
    setBaseUrl(GATEWAY);
  });

  it("signs in in the WebView, taking the provider's redirect through the gateway", async () => {
    serveExchange(200, SESSION);
    const { onSession } = await renderModal({ serverUrl: TAILNET });
    // The auth browser can't send the provider's redirect through the gateway.
    expect(mockOpenAuthSession).not.toHaveBeenCalled();
    const login = mockWebViewProps?.source.uri;
    expect(login).toMatch(
      new RegExp(
        `^${GATEWAY}/api/auth/oidc/login\\?app_redirect=aurralpocket%3A%2F%2Fsso&code_challenge=[\\w-]{43}$`,
      ),
    );

    let allowed: boolean | undefined;
    await act(async () => {
      allowed = navigate("https://idp.example.com/authorize");
    });
    expect(allowed).toBe(true);

    await act(async () => {
      allowed = navigate(`${TAILNET}/sso/callback?code=abc&state=xyz`);
    });
    expect(allowed).toBe(false);
    expect(mockWebViewProps?.source.uri).toBe(
      `${GATEWAY}/sso/callback?code=abc&state=xyz`,
    );

    await act(async () => {
      allowed = navigate(APP_REDIRECT);
    });
    expect(allowed).toBe(false);
    expect(exchangeMade(login)).toEqual({
      url: `${GATEWAY}/api/auth/oidc/exchange`,
      code: "code-123",
      verifierFits: true,
    });
    expect(onSession).toHaveBeenCalledWith(SESSION);
  });

  // Otherwise the WebView hands the redirect to the system instead.
  it("lets the redirect to the app reach its own handler", async () => {
    await renderModal({ serverUrl: TAILNET });
    expect(mockWebViewProps?.originWhitelist).toContain("aurralpocket://*");
  });

  it("goes to the gateway when the redirect it wasn't offered fails to load", async () => {
    const screen = await renderModal({ serverUrl: TAILNET });

    await act(async () => {
      mockWebViewProps?.onError({
        nativeEvent: { url: `${TAILNET}/sso/callback?code=abc&state=xyz` },
      });
    });

    expect(mockWebViewProps?.source.uri).toBe(
      `${GATEWAY}/sso/callback?code=abc&state=xyz`,
    );
    expect(
      screen.queryByText("Unable to reach the sign-in page. Check the server."),
    ).toBeNull();
  });

  // Android never offers a server-side redirect to the load handler.
  it.each([
    [
      "the start of a navigation",
      () => mockWebViewProps?.onNavigationStateChange({ url: APP_REDIRECT }),
    ],
    [
      "a failed load",
      () => mockWebViewProps?.onError({ nativeEvent: { url: APP_REDIRECT } }),
    ],
  ])("catches the redirect to the app as %s", async (_, report) => {
    serveExchange(200, SESSION);
    const { onSession, queryByText } = await renderModal({
      serverUrl: TAILNET,
    });

    await act(async () => {
      report();
    });

    expect(onSession).toHaveBeenCalledWith(SESSION);
    expect(
      queryByText("Unable to reach the sign-in page. Check the server."),
    ).toBeNull();
  });

  it("trades the code once when the platform reports the redirect three times", async () => {
    serveExchange(200, SESSION);
    const { onSession } = await renderModal({ serverUrl: TAILNET });

    await act(async () => {
      navigate(APP_REDIRECT);
      mockWebViewProps?.onNavigationStateChange({ url: APP_REDIRECT });
      mockWebViewProps?.onError({ nativeEvent: { url: APP_REDIRECT } });
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(onSession).toHaveBeenCalledTimes(1);
  });
});

describe("OidcSignInModal in the WebView, behind a proxy that wants custom headers", () => {
  const navigate = (url: string) =>
    mockWebViewProps?.onShouldStartLoadWithRequest({ url });

  beforeEach(() => {
    setCustomHeaders(PROXY);
  });

  it("opens the server's OIDC login route with them, asking for the app redirect", async () => {
    await renderModal();
    expect(mockOpenAuthSession).not.toHaveBeenCalled();
    expect(mockWebViewProps?.source.uri).toMatch(
      new RegExp(
        `^${SERVER}/api/auth/oidc/login\\?app_redirect=aurralpocket%3A%2F%2Fsso&code_challenge=`,
      ),
    );
    expect(mockWebViewProps?.source.headers).toEqual(PROXY);
  });

  it("renders nothing while closed, so no provider session is held open", async () => {
    await renderModal({ visible: false });
    expect(mockWebViewProps).toBeNull();
  });

  it("trades the code with the verifier and reports the session", async () => {
    serveExchange(200, SESSION);
    const { onSession } = await renderModal();
    const login = mockWebViewProps?.source.uri;

    await act(async () => {
      navigate(APP_REDIRECT);
    });

    expect(exchangeMade(login)).toEqual({
      url: `${SERVER}/api/auth/oidc/exchange`,
      code: "code-123",
      verifierFits: true,
    });
    expect(mockFetch.mock.calls[0][1].headers).toMatchObject(PROXY);
    expect(onSession).toHaveBeenCalledWith(SESSION);
  });

  it("carries them across the provider's redirect back to the server", async () => {
    await renderModal();
    const callback = `${SERVER}/sso/callback?code=abc&state=xyz`;

    let allowed: boolean | undefined;
    await act(async () => {
      allowed = navigate("https://idp.example.com/authorize");
    });
    expect(allowed).toBe(true);

    // Sent as the page sends it, the proxy would refuse it.
    await act(async () => {
      allowed = navigate(callback);
    });
    expect(allowed).toBe(false);
    expect(mockWebViewProps?.source).toEqual({
      uri: callback,
      headers: PROXY,
    });

    await act(async () => {
      allowed = navigate(callback);
    });
    expect(allowed).toBe(true);
  });

  it("shows the error the server put in the redirect", async () => {
    const { getByText } = await renderModal();
    await act(async () => {
      navigate("aurralpocket://sso#error=OIDC%20login%20session%20expired");
    });
    expect(getByText("OIDC login session expired")).toBeTruthy();
    expect(getByText("Try Again")).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows the error from the exchange", async () => {
    serveExchange(400, { error: "Exchange failed" });
    const { getByText, onSession } = await renderModal();
    await act(async () => {
      navigate(APP_REDIRECT);
    });
    expect(getByText("Exchange failed")).toBeTruthy();
    expect(onSession).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the redirect",
      () =>
        navigate(
          "aurralpocket://sso#error=This%20account%20has%20been%20suspended%20or%20disabled",
        ),
    ],
    [
      "the exchange",
      () => {
        serveExchange(403, {
          error: "This account has been suspended or disabled",
        });
        navigate(APP_REDIRECT);
      },
    ],
  ])("offers no retry to a suspended account, from %s", async (_, refuse) => {
    const { getByText, queryByText, onAccountSuspended, onClose } =
      await renderModal();

    await act(async () => {
      refuse();
    });

    expect(onAccountSuspended).toHaveBeenCalledTimes(1);
    expect(
      getByText("This account has been suspended or disabled"),
    ).toBeTruthy();
    // The provider remembers the user, so a retry lands on the same refusal.
    expect(queryByText("Try Again")).toBeNull();
    await fireEvent.press(getByText("Close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("does not read any other sign-in failure as a suspension", async () => {
    const { onAccountSuspended } = await renderModal();
    await act(async () => {
      navigate("aurralpocket://sso#error=OIDC%20login%20failed");
    });
    expect(onAccountSuspended).not.toHaveBeenCalled();
  });

  it("starts a fresh transaction, with a new verifier, on retry", async () => {
    const { getByText } = await renderModal();
    const first = mockWebViewProps?.source.uri;
    await act(async () => {
      navigate("aurralpocket://sso#error=nope");
    });
    mockWebViewProps = null;
    await fireEvent.press(getByText("Try Again"));
    // The new attempt opens once its PKCE pair is ready.
    await act(async () => {});
    // Set again by the new attempt's WebView, which TypeScript can't see.
    const second = (mockWebViewProps as WebViewProps | null)?.source.uri;
    expect(second).toMatch(/\/api\/auth\/oidc\/login\?app_redirect=/);
    expect(second).not.toBe(first);
  });
});
