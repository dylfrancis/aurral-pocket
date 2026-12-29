jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock("expo/fetch", () => ({
  fetch: jest.fn(),
}));

import {
  ApiError,
  api,
  artistImageSource,
  authenticatedClipUrl,
  authenticatedImageUrl,
  buildAuthenticatedUrl,
  imageSource,
  notifyReAuthResult,
  serverImageSource,
  setAuthToken,
  setBaseUrl,
  setCustomHeaders,
  setOnAccountSuspended,
  setOnAuthRefreshed,
  setOnSessionExpired,
} from "@/lib/api/client";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetch } from "expo/fetch";

const mockFetch = fetch as jest.MockedFunction<typeof fetch>;
const mockSecureStore = SecureStore as jest.Mocked<typeof SecureStore>;

function mockResponse(init: {
  ok?: boolean;
  status?: number;
  statusText?: string;
  body?: unknown;
  headers?: Record<string, string>;
}): any {
  const {
    ok = true,
    status = 200,
    statusText = "OK",
    body = {},
    headers = {},
  } = init;
  const text =
    typeof body === "string"
      ? body
      : body === undefined
        ? ""
        : JSON.stringify(body);
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    ok,
    status,
    statusText,
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
    },
    text: () => Promise.resolve(text),
    json: () =>
      Promise.resolve(typeof body === "string" ? JSON.parse(body) : body),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  mockSecureStore.getItemAsync.mockReset();
  mockSecureStore.setItemAsync.mockReset();
  setAuthToken(null);
  setOnSessionExpired(null);
  setOnAccountSuspended(null);
  setOnAuthRefreshed(null);
  setBaseUrl("https://test.example");
  setCustomHeaders({});
});

describe("ApiError", () => {
  it("has correct properties", () => {
    const error = new ApiError(401, "Unauthorized", { detail: "bad token" });
    expect(error.status).toBe(401);
    expect(error.message).toBe("Unauthorized");
    expect(error.body).toEqual({ detail: "bad token" });
    expect(error.isNetworkError).toBe(false);
    expect(error.name).toBe("ApiError");
    expect(error).toBeInstanceOf(Error);
  });

  it("identifies network errors with status 0", () => {
    expect(new ApiError(0, "Network error").isNetworkError).toBe(true);
  });

  it("non-network errors return false", () => {
    expect(new ApiError(500, "Server error").isNetworkError).toBe(false);
  });
});

describe("setBaseUrl", () => {
  afterEach(() => setBaseUrl(""));

  it("sets baseURL with /api suffix", () => {
    setBaseUrl("https://example.com");
    expect(api.defaults.baseURL).toBe("https://example.com/api");
  });

  it("clears baseURL when given empty string", () => {
    setBaseUrl("");
    expect(api.defaults.baseURL).toBe("");
  });
});

describe("auth token on outgoing requests", () => {
  it("attaches Bearer token to requests when set", async () => {
    setAuthToken("test-token-123");
    mockFetch.mockResolvedValueOnce(mockResponse({ body: { ok: true } }));

    await api.get("/ping");

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const init = mockFetch.mock.calls[0][1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token-123",
    );
  });

  it("does not attach Authorization when token is null", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse({ body: { ok: true } }));

    await api.get("/ping");

    const init = mockFetch.mock.calls[0][1] as RequestInit | undefined;
    expect(
      (init?.headers as Record<string, string>).Authorization,
    ).toBeUndefined();
  });
});

describe("custom headers", () => {
  const PROXY_HEADERS = {
    "CF-Access-Client-Id": "id.access",
    "CF-Access-Client-Secret": "s3cr3t",
  };

  it("go with every API request, beside the session token", async () => {
    setAuthToken("test-token-123");
    setCustomHeaders(PROXY_HEADERS);
    mockFetch.mockResolvedValueOnce(mockResponse({ body: { ok: true } }));

    await api.get("/ping");

    const init = mockFetch.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.headers).toEqual({
      ...PROXY_HEADERS,
      "Content-Type": "application/json",
      Authorization: "Bearer test-token-123",
    });
  });

  it("go with images the server serves, by path or by its own URL", () => {
    setAuthToken("test-token-123");
    setCustomHeaders(PROXY_HEADERS);

    expect(serverImageSource("/api/library/albums/12/cover")).toEqual({
      uri: "https://test.example/api/library/albums/12/cover",
      headers: { ...PROXY_HEADERS, Authorization: "Bearer test-token-123" },
    });
    expect(
      imageSource("https://TEST.example/api/image-proxy/ab12.jpg"),
    ).toEqual({
      uri: "https://TEST.example/api/image-proxy/ab12.jpg",
      headers: PROXY_HEADERS,
    });
  });

  it("never reach another host", () => {
    setCustomHeaders(PROXY_HEADERS);

    expect(
      serverImageSource("https://coverartarchive.org/release-group/1/front"),
    ).toEqual({ uri: "https://coverartarchive.org/release-group/1/front" });
    expect(imageSource("https://test.example.evil.com/cover.jpg")).toEqual({
      uri: "https://test.example.evil.com/cover.jpg",
    });
  });
});

describe("buildAuthenticatedUrl", () => {
  it("carries the session token in the query string", () => {
    setAuthToken("test-token-123");

    expect(buildAuthenticatedUrl("/library/canonical-stream/1/2")).toBe(
      "https://test.example/api/library/canonical-stream/1/2?token=test-token-123",
    );
  });

  it("escapes a token that contains URL punctuation", () => {
    setAuthToken("a+b/c=d");

    expect(buildAuthenticatedUrl("/ping")).toBe(
      "https://test.example/api/ping?token=a%2Bb%2Fc%3Dd",
    );
  });

  it("returns null without a token, because the server would answer 401", () => {
    expect(buildAuthenticatedUrl("/ping")).toBeNull();
  });

  it("returns null before the server address is known", () => {
    setBaseUrl("");
    setAuthToken("test-token-123");

    expect(buildAuthenticatedUrl("/ping")).toBeNull();
  });
});

describe("authenticatedImageUrl", () => {
  it("adds the session token after the cover's version", () => {
    setAuthToken("test-token-123");

    expect(authenticatedImageUrl("/api/library/albums/12/cover?v=abc")).toBe(
      "https://test.example/api/library/albums/12/cover?v=abc&token=test-token-123",
    );
  });

  it("starts the query when the path has none", () => {
    setAuthToken("test-token-123");

    expect(authenticatedImageUrl("/api/library/albums/12/cover")).toBe(
      "https://test.example/api/library/albums/12/cover?token=test-token-123",
    );
  });

  it("never sends the session token to another host", () => {
    setAuthToken("test-token-123");

    expect(
      authenticatedImageUrl(
        "https://coverartarchive.org/release-group/1/front",
      ),
    ).toBe("https://coverartarchive.org/release-group/1/front");
  });

  it("has no URL to give while signed out, so the caller can fall back", () => {
    setAuthToken(null);

    expect(authenticatedImageUrl("/api/library/albums/12/cover")).toBeNull();
  });
});

describe("authenticatedClipUrl", () => {
  it("adds the session token to a server clip, which answers 401 without it", () => {
    setAuthToken("test-token-123");

    expect(
      authenticatedClipUrl("/api/deezer/preview?artist=Radiohead&track=Creep"),
    ).toBe(
      "https://test.example/api/deezer/preview?artist=Radiohead&track=Creep&token=test-token-123",
    );
  });

  it("never sends the session token to another host", () => {
    setAuthToken("test-token-123");

    expect(authenticatedClipUrl("https://cdn.example/clip.mp3")).toBe(
      "https://cdn.example/clip.mp3",
    );
  });

  it("has no server clip to give while signed out", () => {
    setAuthToken(null);

    expect(
      authenticatedClipUrl("/api/deezer/preview?artist=Radiohead&track=Creep"),
    ).toBeNull();
  });
});

describe("serverImageSource", () => {
  it("loads a server artwork path with the session token in a header", () => {
    setAuthToken("test-token-123");

    expect(serverImageSource("/api/library/albums/12/cover?v=abc")).toEqual({
      uri: "https://test.example/api/library/albums/12/cover?v=abc",
      headers: { Authorization: "Bearer test-token-123" },
    });
  });

  it("never sends the session token to another host", () => {
    setAuthToken("test-token-123");

    expect(
      serverImageSource("https://coverartarchive.org/release-group/1/front"),
    ).toEqual({ uri: "https://coverartarchive.org/release-group/1/front" });
  });
});

describe("through the Tailscale gateway", () => {
  it("reads the gateway's own 502 as the phone being offline", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        headers: { "X-Pocket-Gateway": "unreachable" },
      }),
    );
    await expect(api.get("/health/live")).rejects.toMatchObject({
      isNetworkError: true,
    });

    // A 502 from a reverse proxy is still the server's answer.
    mockFetch.mockResolvedValueOnce(
      mockResponse({ ok: false, status: 502, statusText: "Bad Gateway" }),
    );
    await expect(api.get("/health/live")).rejects.toMatchObject({
      status: 502,
      isNetworkError: false,
    });
  });

  it.each([
    ["certificate-refused", "The server refused your client certificate."],
    ["certificate-unavailable", "can’t use your client certificate."],
    ["server-untrusted", "The server’s certificate isn’t trusted"],
    ["server-unreachable", "Unable to reach server. Check your connection."],
  ])("names the gateway's %s refusal", async (reason, words) => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        headers: { "X-Pocket-Gateway": reason },
      }),
    );
    const error = await api.get("/health/live").catch((e: ApiError) => e);
    expect(error).toMatchObject({
      isNetworkError: true,
      gatewayRefusal: reason,
    });
    expect((error as ApiError).message).toContain(words);
  });

  // nginx finishes the handshake either way and answers with a page.
  it.each([
    ["No required SSL certificate was sent", "needed"],
    ["The SSL certificate error", "refused"],
  ])(
    "reads nginx's “%s” page as a certificate problem",
    async (title, problem) => {
      mockFetch.mockResolvedValueOnce(
        mockResponse({
          ok: false,
          status: 400,
          statusText: "Bad Request",
          body: `<html>\n<head><title>400 ${title}</title></head>\n<body></body></html>`,
        }),
      );
      const error = await api.get("/health/live").catch((e: ApiError) => e);
      expect(error).toMatchObject({ status: 400, certificateProblem: problem });
      expect((error as ApiError).message).toMatch(/client certificate/);
    },
  );

  it("says to sign in again when the node needs it", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        headers: { "X-Pocket-Gateway": "needs-login" },
      }),
    );
    await expect(api.get("/health/live")).rejects.toMatchObject({
      isNetworkError: true,
      message: "Tailscale needs you to sign in again. Go to Settings › Server.",
    });
  });
});

describe("query params", () => {
  it("serializes params onto the URL", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse({ body: [] }));

    await api.get("/search", { params: { q: "the smiths", limit: 10 } });

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toBe("https://test.example/api/search?q=the%20smiths&limit=10");
  });

  it("omits nullish params", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse({ body: [] }));

    await api.get("/search", { params: { q: "hi", cursor: undefined } });

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toBe("https://test.example/api/search?q=hi");
  });
});

describe("timeout", () => {
  afterEach(() => jest.useRealTimers());

  it("gives up on a body that stalls after its headers", async () => {
    jest.useFakeTimers();
    mockFetch.mockImplementationOnce(async (_url, init) => ({
      ...mockResponse({}),
      text: () =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("Aborted")),
          ),
        ),
    }));

    const failed = expect(
      api.get("/library/artists", { timeout: 1_000 }),
    ).rejects.toMatchObject({
      status: 0,
      message: "Unable to reach server. Check your connection.",
    });
    await jest.advanceTimersByTimeAsync(1_000);
    await failed;
  });
});

describe("response parsing", () => {
  it("returns the parsed JSON body", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ body: { name: "Radiohead" } }),
    );

    await expect(api.get("/artist")).resolves.toEqual({ name: "Radiohead" });
  });

  it("throws ApiError with status + message for 5xx", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 500,
        statusText: "Server Error",
        body: { error: "boom" },
      }),
    );

    await expect(api.get("/breaks")).rejects.toMatchObject({
      status: 500,
      message: "boom",
    });
  });

  it("prefers the body's message to its error label, and keeps the body", async () => {
    const body = {
      error: "Forbidden",
      message: "Permission required: accessPlaylists",
    };
    mockFetch.mockResolvedValueOnce(
      mockResponse({ ok: false, status: 403, body }),
    );

    await expect(api.get("/playlists/status")).rejects.toMatchObject({
      status: 403,
      message: "Permission required: accessPlaylists",
      body,
    });
  });

  it("throws network ApiError when fetch rejects", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("network down"));

    await expect(api.get("/anything")).rejects.toMatchObject({
      status: 0,
      message: expect.stringContaining("Unable to reach server"),
    });
  });

  it("throws a generic ApiError when a 200 body is HTML with no proxy fingerprint", async () => {
    // No cf-ray, no Cloudflare strings — could be Nginx, Træfik, captive portal.
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        body: "<html><body>Something went wrong</body></html>",
      }),
    );

    await expect(
      api.post("/auth/login", { username: "u", password: "p" }),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining("non-JSON response"),
    });
  });

  it("identifies a Cloudflare challenge page from the response body", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        headers: { "cf-ray": "abc123-DFW", server: "cloudflare" },
        body: "<html><head><title>Just a moment...</title></head></html>",
      }),
    );

    await expect(
      api.post("/auth/login", { username: "u", password: "p" }),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining("Cloudflare is challenging"),
    });
  });

  it("identifies a generic Cloudflare block when the body is not a challenge", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        headers: { "cf-ray": "abc123-DFW" },
        body: "<html><body>cloudflare error 1020</body></html>",
      }),
    );

    await expect(
      api.post("/auth/login", { username: "u", password: "p" }),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining("Blocked by Cloudflare"),
    });
  });

  it("allows empty 204-style bodies through", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ status: 204, statusText: "No Content", body: "" }),
    );

    await expect(api.delete("/something")).resolves.toBeUndefined();
  });
});

describe("401 handling", () => {
  beforeEach(() => setAuthToken("session-token"));

  function rememberAlice() {
    mockSecureStore.getItemAsync.mockImplementation(async (key: string) => {
      if (key === "remember_credentials") return "true";
      if (key === "saved_username") return "alice";
      if (key === "saved_password") return "secret";
      return null;
    });
  }

  const lostSession = () =>
    mockResponse({
      ok: false,
      status: 401,
      body: { error: "Unauthorized", code: "SESSION_INVALID" },
    });

  it("opens the re-auth modal and throws 401 when the user dismisses it", async () => {
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 401,
        body: { error: "no" },
      }),
    );
    const onExpired = jest.fn(() => notifyReAuthResult(false));
    setOnSessionExpired(onExpired);

    await expect(api.get("/me")).rejects.toThrow(ApiError);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a body", { body: { ok: true } }, { ok: true }],
    ["no body", { status: 204, body: "" }, undefined],
  ])(
    "retries the failed request after the modal signals re-auth success, answered with %s",
    async (_answer, retried, expected) => {
      mockSecureStore.getItemAsync.mockResolvedValue(null);
      mockFetch.mockResolvedValueOnce(
        mockResponse({
          ok: false,
          status: 401,
          body: { error: "expired" },
        }),
      );
      mockFetch.mockResolvedValueOnce(mockResponse(retried));

      setOnSessionExpired(() => {
        setAuthToken("fresh-token");
        notifyReAuthResult(true);
      });

      await expect(api.get("/me")).resolves.toEqual(expected);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    },
  );

  it("asks for a password instead of using a saved one for an SSO session", async () => {
    rememberAlice();
    // The SSO flag, the only thing this path reads from AsyncStorage.
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce("true");
    mockFetch.mockResolvedValueOnce(lostSession());
    const onExpired = jest.fn(() => notifyReAuthResult(false));
    setOnSessionExpired(onExpired);

    await expect(api.get("/library/artists")).rejects.toThrow(ApiError);

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("performs silent re-auth and retries when remember is on", async () => {
    mockSecureStore.getItemAsync.mockImplementation(async (key: string) => {
      if (key === "remember_credentials") return "true";
      if (key === "saved_username") return "alice";
      if (key === "saved_password") return "secret";
      return null;
    });
    mockSecureStore.setItemAsync.mockResolvedValue(undefined);

    // 1st: original request → 401
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 401,
        body: { error: "expired" },
      }),
    );
    // 2nd: silent re-auth /auth/login → new token
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        body: {
          token: "new-token",
          expiresAt: Date.now() + 60_000,
          user: { id: 1, username: "alice", role: "user" },
        },
      }),
    );
    // 3rd: retry of original request → 200
    mockFetch.mockResolvedValueOnce(mockResponse({ body: { success: true } }));

    const onRefreshed = jest.fn();
    setOnAuthRefreshed(onRefreshed);

    await expect(api.get("/library/artists")).resolves.toEqual({
      success: true,
    });
    expect(onRefreshed).toHaveBeenCalledTimes(1);
    expect(onRefreshed).toHaveBeenCalledWith(
      "new-token",
      JSON.stringify({ id: 1, username: "alice", role: "user" }),
      expect.any(Number),
    );
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("does not retry a request that has already been retried", async () => {
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValue(
      mockResponse({ ok: false, status: 401, body: { error: "still no" } }),
    );
    const onExpired = jest.fn(() => notifyReAuthResult(false));
    setOnSessionExpired(onExpired);

    await expect(api.get("/me")).rejects.toThrow(ApiError);

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("surfaces 401 from /auth/login as ApiError without opening re-auth modal", async () => {
    // A 401 on the login endpoint means wrong credentials, not session expiry.
    // It must reach the login form's error renderer, not the re-auth modal —
    // which would render with no user context and a no-op Continue button.
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 401,
        body: { error: "Invalid username or password" },
      }),
    );
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(
      api.post("/auth/login", { username: "u", password: "wrong" }),
    ).rejects.toMatchObject({
      status: 401,
      message: "Invalid username or password",
    });
    expect(onExpired).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("leaves reauth_required to the caller, because the session is still good", async () => {
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 401,
        body: {
          error: "reauth_required",
          message: "Please confirm your credentials to continue",
        },
      }),
    );
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(api.post("/users/me/password", {})).rejects.toMatchObject({
      isReauthRequired: true,
      message: "Please confirm your credentials to continue",
    });
    expect(onExpired).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("treats a 401 from /auth/logout as the session already being over", async () => {
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce(lostSession());
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(api.post("/auth/logout")).rejects.toMatchObject({
      status: 401,
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("reports a suspension instead of asking for a password nobody can use", async () => {
    rememberAlice();
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 403,
        body: { error: "This account has been suspended or disabled" },
      }),
    );
    const onExpired = jest.fn();
    const onSuspended = jest.fn();
    setOnSessionExpired(onExpired);
    setOnAccountSuspended(onSuspended);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onSuspended).toHaveBeenCalledTimes(1);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("does not read a proxy's 403 on silent re-auth as a suspension", async () => {
    rememberAlice();
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockResolvedValueOnce(
      mockResponse({ ok: false, status: 403, body: { error: "Forbidden" } }),
    );
    const onExpired = jest.fn(() => notifyReAuthResult(false));
    const onSuspended = jest.fn();
    setOnSessionExpired(onExpired);
    setOnAccountSuspended(onSuspended);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onSuspended).not.toHaveBeenCalled();
  });

  // Siri can start the app with no screen, so no modal can open, and a 401
  // left waiting for one would hold every later 401 with it.
  it("fails a 401 at once when no screen can ask for the password", async () => {
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockResolvedValueOnce(lostSession());
    setOnSessionExpired(null);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    await expect(api.get("/library/albums")).rejects.toMatchObject({
      status: 401,
    });
  });

  it("opens nothing for a 401 that lands after sign-out", async () => {
    rememberAlice();
    mockFetch.mockImplementationOnce(async () => {
      setAuthToken(null);
      return lostSession();
    });
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onExpired).not.toHaveBeenCalled();
    // A saved password must not sign the user back in after they left.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("lets a sign-out stand when the silent login answers after it", async () => {
    rememberAlice();
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockImplementationOnce(async () => {
      setAuthToken(null);
      return mockResponse({
        body: {
          token: "new-token",
          expiresAt: Date.now() + 60_000,
          user: { id: 1, username: "alice", role: "user" },
        },
      });
    });
    const onRefreshed = jest.fn();
    setOnAuthRefreshed(onRefreshed);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onRefreshed).not.toHaveBeenCalled();
    expect(buildAuthenticatedUrl("/ping")).toBeNull();
  });

  it("opens no prompt when sign-out lands during the silent attempt", async () => {
    rememberAlice();
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockImplementationOnce(async () => {
      setAuthToken(null);
      return mockResponse({
        ok: false,
        status: 401,
        body: { error: "Invalid username or password" },
      });
    });
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("leaves the account switched to alone when the last one's 401 lands", async () => {
    rememberAlice();
    mockFetch.mockImplementationOnce(async () => {
      setAuthToken(null);
      setAuthToken("other-account-token");
      return lostSession();
    });
    const onExpired = jest.fn();
    setOnSessionExpired(onExpired);

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(onExpired).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("drops the last account's silent login once another account is open", async () => {
    rememberAlice();
    mockFetch.mockResolvedValueOnce(lostSession());
    mockFetch.mockImplementationOnce(async () => {
      setAuthToken(null);
      setAuthToken("other-account-token");
      return mockResponse({
        body: {
          token: "alices-new-token",
          expiresAt: Date.now() + 60_000,
          user: { id: 1, username: "alice", role: "user" },
        },
      });
    });

    await expect(api.get("/library/artists")).rejects.toMatchObject({
      status: 401,
    });
    expect(buildAuthenticatedUrl("/ping")).toContain("other-account-token");
  });
});

describe("ETag revalidation", () => {
  it("sends If-None-Match and reuses cached JSON on 304 Not Modified", async () => {
    setAuthToken("tok-1");
    const payload = { items: [{ id: 1, title: "Track" }] };
    mockFetch.mockResolvedValueOnce(
      mockResponse({ body: payload, headers: { ETag: 'W/"abc123"' } }),
    );
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        ok: false,
        status: 304,
        statusText: "Not Modified",
        body: "",
      }),
    );

    const first = await api.get("/library", { params: { kind: "tracks" } });
    const second = await api.get("/library", { params: { kind: "tracks" } });

    expect(first).toEqual(payload);
    expect(second).toBe(first);
    const secondInit = mockFetch.mock.calls[1][1] as RequestInit | undefined;
    expect(
      (secondInit?.headers as Record<string, string>)["If-None-Match"],
    ).toBe('W/"abc123"');
  });

  it("clears cached ETags when the session token changes", async () => {
    setAuthToken("tok-1");
    mockFetch.mockResolvedValueOnce(
      mockResponse({ body: { user: "a" }, headers: { ETag: 'W/"v1"' } }),
    );
    await api.get("/library");

    setAuthToken("tok-2");
    mockFetch.mockResolvedValueOnce(mockResponse({ body: { user: "b" } }));
    await api.get("/library");

    const secondInit = mockFetch.mock.calls[1][1] as RequestInit | undefined;
    expect(
      (secondInit?.headers as Record<string, string>)["If-None-Match"],
    ).toBeUndefined();
  });

  it("keeps artistImageSource cacheKey free of the session token", () => {
    setAuthToken("secret-tok");
    const source = artistImageSource("mbid-1", 200);
    expect(source).toEqual({
      uri: "https://test.example/api/artists/mbid-1/image?w=256&token=secret-tok",
      cacheKey: "https://test.example/api/artists/mbid-1/image?w=256",
    });
  });
});
