import type { TailscaleStatus } from "@/modules/tailscale";

let mockPush: ((status: TailscaleStatus) => void) | null = null;
const mockStart = jest.fn((_options: { port?: number }) =>
  Promise.resolve(47862),
);
const mockStop = jest.fn(() => Promise.resolve());
const mockForget = jest.fn((_controlURL?: string) => Promise.resolve());
const mockSignIn = jest.fn(() => Promise.resolve());
const mockCloseBrowserTab = jest.fn(() => Promise.resolve());
let mockIsAndroid = false;

jest.mock("@/modules/tailscale", () => ({
  isTailscaleAvailable: true,
  startNativeGateway: (options: { port?: number }) => mockStart(options),
  stopTailscale: () => mockStop(),
  forgetTailscale: (controlURL?: string) => mockForget(controlURL),
  signInTailscale: () => mockSignIn(),
  closeBrowserTab: () => mockCloseBrowserTab(),
  getTailscaleStatus: () => Promise.resolve({ state: "NoState" }),
  addTailscaleStatusListener: (listener: (status: TailscaleStatus) => void) => {
    mockPush = listener;
    return { remove() {} };
  },
}));

jest.mock("@/constants/platform", () => ({
  get IS_ANDROID() {
    return mockIsAndroid;
  },
  get IS_IOS() {
    return !mockIsAndroid;
  },
}));

jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(),
  dismissBrowser: jest.fn(),
}));

const SERVER = "http://aurral-host:3002";
const OVER_TAILNET = { tailscale: {}, certificate: null };

/** Fresh module state for each test: the gateway is a singleton. */
function load() {
  let tailscale!: typeof import("@/lib/tailscale");
  let client!: typeof import("@/lib/api/client");
  let browser!: { openBrowserAsync: jest.Mock; dismissBrowser: jest.Mock };
  // Read AppState off the module when it's used: its getter can hand back
  // another instance than the one the library registered with.
  let reactNative!: {
    AppState: { addEventListener: jest.Mock; currentState: unknown };
  };
  jest.isolateModules(() => {
    tailscale = require("@/lib/tailscale");
    client = require("@/lib/api/client");
    browser = require("expo-web-browser");
    reactNative = require("react-native");
  });
  return { tailscale, client, browser, reactNative };
}

function push(status: TailscaleStatus) {
  mockPush?.(status);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPush = null;
  mockIsAndroid = false;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("waitForTailnet", () => {
  it("resolves once the node is on the tailnet", async () => {
    const { tailscale } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    const joined = tailscale.waitForTailnet();
    push({ state: "Starting", port: 47862 });
    push({ state: "Running", port: 47862 });

    await expect(joined).resolves.toBeUndefined();
  });

  it("opens the sign-in page once, and gives up when it closes unsigned", async () => {
    jest.useFakeTimers();
    const { tailscale, browser } = load();
    let close!: () => void;
    browser.openBrowserAsync.mockReturnValue(
      new Promise((resolve) => {
        close = () => resolve({ type: "cancel" });
      }),
    );
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    const joined = tailscale.waitForTailnet();
    const outcome = expect(joined).rejects.toThrow(
      "Tailscale sign-in wasn't finished.",
    );
    push({ state: "NeedsLogin", loginURL: "https://login.tailscale.com/a/1" });
    // tsnet refreshes the URL while the page is still open.
    push({ state: "NeedsLogin", loginURL: "https://login.tailscale.com/a/2" });
    expect(browser.openBrowserAsync).toHaveBeenCalledTimes(1);
    expect(browser.openBrowserAsync).toHaveBeenCalledWith(
      "https://login.tailscale.com/a/1",
    );

    close();
    await jest.advanceTimersByTimeAsync(10_000);
    await outcome;
  });

  it("closes the sign-in page once the node is on the tailnet", async () => {
    const { tailscale, browser } = load();
    browser.openBrowserAsync.mockReturnValue(new Promise(() => {}));
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    const joined = tailscale.waitForTailnet();
    push({ state: "NeedsLogin", loginURL: "https://login.tailscale.com/a/1" });
    push({ state: "Running", port: 47862 });

    await expect(joined).resolves.toBeUndefined();
    expect(browser.dismissBrowser).toHaveBeenCalled();
  });

  // Android's Custom Tab answers as soon as it opens, not when it closes.
  it("on Android, waits for the app to come back before giving up", async () => {
    jest.useFakeTimers();
    const { tailscale, browser, reactNative } = load();
    browser.openBrowserAsync.mockResolvedValue({ type: "opened" });
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    const joined = tailscale.waitForTailnet();
    let settled = false;
    joined.catch(() => {}).finally(() => (settled = true));
    push({ state: "NeedsLogin", loginURL: "https://login.tailscale.com/a/1" });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(false);

    const onChange =
      reactNative.AppState.addEventListener.mock.calls.at(-1)?.[1];
    onChange("background");
    onChange("active");
    const outcome = expect(joined).rejects.toThrow(
      "Tailscale sign-in wasn't finished.",
    );
    await jest.advanceTimersByTimeAsync(10_000);
    await outcome;
  });

  it("reports a refused auth key instead of opening the sign-in page", async () => {
    jest.useFakeTimers();
    const { tailscale, browser } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET, "tskey-auth-1");

    const joined = tailscale.waitForTailnet({ usingAuthKey: true });
    const outcome = expect(joined).rejects.toThrow(
      "Tailscale didn't accept the auth key: invalid key",
    );
    push({
      state: "NeedsLogin",
      loginURL: "https://login.tailscale.com/a/1",
      error: "invalid key",
    });
    await jest.advanceTimersByTimeAsync(10_000);

    await outcome;
    expect(browser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("stops waiting when it's cancelled", async () => {
    const { tailscale } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    const controller = new AbortController();

    const joined = tailscale.waitForTailnet({ signal: controller.signal });
    controller.abort();

    await expect(joined).rejects.toThrow("Joining the tailnet was cancelled.");
  });
});

describe("the gateway", () => {
  it("moves the API client to a new port", async () => {
    const { tailscale, client } = load();
    client.setBaseUrl(await tailscale.startGateway(SERVER, OVER_TAILNET));

    push({ state: "Running", port: 50123 });

    expect(client.getServerUrl()).toBe("http://127.0.0.1:50123");
  });

  it("starts only after an earlier forget has finished", async () => {
    const { tailscale } = load();
    let finishForget!: () => void;
    mockForget.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishForget = resolve;
      }),
    );

    const forgetting = tailscale.forgetGateway(null);
    const starting = tailscale.startGateway(SERVER, OVER_TAILNET);
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockStart).not.toHaveBeenCalled();

    finishForget();
    await forgetting;
    await starting;
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

describe("a gateway for a client certificate alone", () => {
  const MTLS_SERVER = "https://aurral.example";
  const CERTIFICATE = { id: "ab12", name: "Ada's iPhone", expiresAt: 1 };

  it("starts without a tailnet, showing the certificate", async () => {
    const { tailscale } = load();

    await tailscale.startGateway(MTLS_SERVER, {
      tailscale: null,
      certificate: CERTIFICATE,
    });

    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({
        tailnet: false,
        upstream: MTLS_SERVER,
        certificate: "ab12",
      }),
    );
    expect(tailscale.gatewayUrlFor(MTLS_SERVER)).toBe("http://127.0.0.1:47862");
  });

  it("starts again with another certificate", async () => {
    const route = { tailscale: null, certificate: CERTIFICATE };
    const { tailscale } = load();
    await tailscale.startGateway(MTLS_SERVER, route);
    await tailscale.startGateway(MTLS_SERVER, route);
    expect(mockStop).not.toHaveBeenCalled();

    await tailscale.startGateway(MTLS_SERVER, {
      ...route,
      certificate: { ...CERTIFICATE, id: "cd34" },
    });

    expect(mockStop).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenLastCalledWith(
      expect.objectContaining({ certificate: "cd34" }),
    );
  });

  // Connecting forgets a node an earlier Tailscale try left behind.
  it("keeps running while a node is forgotten", async () => {
    const { tailscale } = load();
    await tailscale.startGateway(MTLS_SERVER, {
      tailscale: null,
      certificate: CERTIFICATE,
    });

    await tailscale.forgetGateway(null, "2");

    expect(mockForget).toHaveBeenCalled();
    expect(mockStop).not.toHaveBeenCalled();
    expect(tailscale.isGatewayRunning()).toBe(true);
    expect(tailscale.gatewayUrlFor(MTLS_SERVER)).toBe("http://127.0.0.1:47862");
  });
});

describe("signing in again", () => {
  const LOGIN = "https://login.tailscale.com/a/1";

  it("at launch, asks Tailscale for a page when the node has none, then opens it", async () => {
    const { tailscale, browser } = load();
    browser.openBrowserAsync.mockResolvedValue({ type: "cancel" });
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    tailscale.signInWhenAsked();
    // An expired key: Tailscale says so, without a page.
    push({ state: "NeedsLogin" });
    push({ state: "NeedsLogin" });
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    expect(browser.openBrowserAsync).not.toHaveBeenCalled();

    push({ state: "NeedsLogin", loginURL: LOGIN });
    expect(browser.openBrowserAsync).toHaveBeenCalledWith(LOGIN);
  });

  it("closes the page it opened once the node is back on the tailnet", async () => {
    const { tailscale, browser } = load();
    browser.openBrowserAsync.mockReturnValue(new Promise(() => {}));
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    push({ state: "Running", port: 47862 });

    tailscale.signInWhenAsked();
    push({ state: "NeedsLogin", loginURL: LOGIN });
    expect(browser.openBrowserAsync).toHaveBeenCalledWith(LOGIN);
    expect(browser.dismissBrowser).not.toHaveBeenCalled();

    push({ state: "Running", port: 47862 });
    expect(browser.dismissBrowser).toHaveBeenCalled();
  });

  it("tells a screen that failed when the node is back on the tailnet", async () => {
    const { tailscale } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    push({ state: "NeedsLogin" });
    const back = jest.fn();
    const stop = tailscale.onBackOnTailnet(back);

    push({ state: "NeedsLogin" });
    expect(back).not.toHaveBeenCalled();
    push({ state: "Running", port: 47862 });
    push({ state: "Running", port: 47862 });

    expect(back).toHaveBeenCalledTimes(1);
    stop();
  });

  describe("on Android, where only the app's task can close the tab", () => {
    beforeEach(() => {
      mockIsAndroid = true;
    });

    it("closes the sign-in tab once the node is back on the tailnet", async () => {
      const { tailscale, browser } = load();
      // Android's Custom Tab answers as soon as it opens.
      browser.openBrowserAsync.mockResolvedValue({ type: "opened" });
      await tailscale.startGateway(SERVER, OVER_TAILNET);
      push({ state: "Running", port: 47862 });

      tailscale.signInWhenAsked();
      push({ state: "NeedsLogin", loginURL: LOGIN });
      await new Promise((resolve) => setImmediate(resolve));
      push({ state: "Running", port: 47862 });

      expect(mockCloseBrowserTab).toHaveBeenCalledTimes(1);
      expect(browser.dismissBrowser).not.toHaveBeenCalled();
    });

    it("leaves the tabs alone once the user is back in the app", async () => {
      const { tailscale, browser, reactNative } = load();
      browser.openBrowserAsync.mockResolvedValue({ type: "opened" });
      await tailscale.startGateway(SERVER, OVER_TAILNET);
      push({ state: "Running", port: 47862 });

      tailscale.signInWhenAsked();
      push({ state: "NeedsLogin", loginURL: LOGIN });
      await new Promise((resolve) => setImmediate(resolve));
      // The user closed the tab, or went back to the app, on their own.
      for (const [, onChange] of reactNative.AppState.addEventListener.mock
        .calls) {
        onChange("background");
        onChange("active");
      }
      push({ state: "Running", port: 47862 });

      expect(mockCloseBrowserTab).not.toHaveBeenCalled();
    });
  });

  it("leaves a node started after the launch one alone", async () => {
    const { tailscale, browser } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    tailscale.signInWhenAsked();
    push({ state: "Off" });
    // A new node joining with an auth key passes through NeedsLogin.
    push({ state: "NeedsLogin" });
    push({ state: "NeedsLogin", loginURL: LOGIN });

    expect(mockSignIn).not.toHaveBeenCalled();
    expect(browser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("waits for the app to come to the front before opening the page", async () => {
    const { tailscale, browser, reactNative } = load();
    browser.openBrowserAsync.mockResolvedValue({ type: "cancel" });
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    reactNative.AppState.currentState = "background";

    tailscale.signInWhenAsked();
    push({ state: "NeedsLogin", loginURL: LOGIN });
    expect(browser.openBrowserAsync).not.toHaveBeenCalled();

    reactNative.AppState.currentState = "active";
    const onChange =
      reactNative.AppState.addEventListener.mock.calls.at(-1)?.[1];
    onChange("active");
    expect(browser.openBrowserAsync).toHaveBeenCalledWith(LOGIN);
  });

  it("from Settings, asks for a page when there's none and opens it once it comes", async () => {
    const { tailscale, browser } = load();
    browser.openBrowserAsync.mockResolvedValue({ type: "cancel" });
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    push({ state: "NeedsLogin" });

    const opening = tailscale.openTailscaleSignIn();
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    push({ state: "NeedsLogin", loginURL: LOGIN });

    await opening;
    expect(browser.openBrowserAsync).toHaveBeenCalledWith(LOGIN);
  });

  it("gives up when Tailscale sends no page", async () => {
    jest.useFakeTimers();
    const { tailscale, browser } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);
    push({ state: "NeedsLogin" });

    const opening = expect(tailscale.openTailscaleSignIn()).rejects.toThrow(
      "Tailscale didn't send a sign-in page.",
    );
    await jest.advanceTimersByTimeAsync(15_000);

    await opening;
    expect(browser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("joins with a new auth key as a new node, after the old one goes", async () => {
    const { tailscale, client } = load();
    await tailscale.startGateway(SERVER, OVER_TAILNET);

    const joined = tailscale.rejoinTailnet(
      SERVER,
      OVER_TAILNET,
      "tskey-auth-2",
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockForget).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenLastCalledWith(
      expect.objectContaining({ upstream: SERVER, authKey: "tskey-auth-2" }),
    );
    expect(mockForget.mock.invocationCallOrder[0]).toBeLessThan(
      mockStart.mock.invocationCallOrder.at(-1)!,
    );
    push({ state: "Running", port: 47862 });

    await expect(joined).resolves.toBeUndefined();
    expect(client.getServerUrl()).toBe("http://127.0.0.1:47862");
  });
});
