import {
  buildOidcLoginUrl,
  gatewayCallbackUrl,
  isHttpUrl,
  parseOidcSession,
  readOidcCompletion,
} from "@/lib/oidc";
const SERVER = "https://aurral.example.com";

const USER = { id: 7, username: "ada", role: "user" as const, permissions: {} };

describe("buildOidcLoginUrl", () => {
  it("points at the server's OIDC login route", () => {
    expect(buildOidcLoginUrl(SERVER)).toBe(
      "https://aurral.example.com/api/auth/oidc/login",
    );
  });

  it("does not double the slash when the server URL has a trailing one", () => {
    expect(buildOidcLoginUrl(`${SERVER}/`)).toBe(
      "https://aurral.example.com/api/auth/oidc/login",
    );
  });
});

describe("gatewayCallbackUrl", () => {
  const GATEWAY = "http://127.0.0.1:47862";

  it.each([
    [
      "the tailnet address Aurral registered",
      "http://aurral-host:3002/sso/callback?code=c&state=s",
      `${GATEWAY}/sso/callback?code=c&state=s`,
    ],
    [
      "a public address Aurral registered",
      "https://aurral.example.com/sso/callback?code=c&state=s",
      `${GATEWAY}/sso/callback?code=c&state=s`,
    ],
    [
      "a server under a base path",
      "https://host.example.ts.net/aurral/sso/callback/?code=c#x",
      `${GATEWAY}/sso/callback?code=c#x`,
    ],
  ])(
    "sends the provider's redirect to %s through the gateway",
    (_, url, want) => {
      expect(gatewayCallbackUrl(GATEWAY, url)).toBe(want);
    },
  );

  it.each([
    ["the gateway's own callback", `${GATEWAY}/sso/callback?code=c`],
    ["another page", "https://idp.example.com/authorize?state=s"],
    [
      "a provider page that only ends alike",
      "https://idp.example.com/sso/callbacks",
    ],
  ])("leaves %s alone", (_, url) => {
    expect(gatewayCallbackUrl(GATEWAY, url)).toBeNull();
  });
});

describe("readOidcCompletion", () => {
  it("reads the code out of the fragment", () => {
    expect(readOidcCompletion(`${SERVER}/sso/complete#code=abc123`)).toEqual({
      kind: "code",
      code: "abc123",
    });
  });

  it("decodes a percent-encoded code", () => {
    expect(readOidcCompletion(`${SERVER}/sso/complete#code=a%2Fb`)).toEqual({
      kind: "code",
      code: "a/b",
    });
  });

  it("reads the error out of the fragment", () => {
    expect(
      readOidcCompletion(
        `${SERVER}/sso/complete#error=OIDC%20login%20session%20expired`,
      ),
    ).toEqual({ kind: "error", message: "OIDC login session expired" });
  });

  it("reads the query too, for a fork that uses it", () => {
    expect(readOidcCompletion(`${SERVER}/sso/complete?code=abc`)).toEqual({
      kind: "code",
      code: "abc",
    });
  });

  it("returns null when the redirect carries neither", () => {
    expect(readOidcCompletion(`${SERVER}/sso/complete`)).toBeNull();
  });
});

describe("parseOidcSession", () => {
  it("accepts a well-formed session", () => {
    const session = { token: "t0ken", expiresAt: 1700, user: USER };
    expect(parseOidcSession(session)).toEqual(session);
  });

  it("rejects a session with no token", () => {
    expect(parseOidcSession({ expiresAt: 1700, user: USER })).toBeNull();
  });

  it("rejects a session whose user is the wrong shape", () => {
    expect(
      parseOidcSession({ token: "t", expiresAt: 1, user: { id: "seven" } }),
    ).toBeNull();
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https", () => {
    expect(isHttpUrl("http://idp.example.com/logout")).toBe(true);
    expect(isHttpUrl("https://idp.example.com/logout")).toBe(true);
  });

  it("rejects any other scheme, since the value comes from server config", () => {
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("file:///etc/passwd")).toBe(false);
    expect(isHttpUrl("")).toBe(false);
  });
});

// The cases above use an https host, but a self-hosted Aurral is often plain
// http on a LAN address. Captured from a live Aurral 2.2.0 run.
describe("against a real server's URLs", () => {
  const LAN = "http://192.168.4.36:3001";
  const REDIRECT = `${LAN}/sso/complete#code=LrWCGJ7VtU-DrGWM1ES9YsGn_rpDLitQJ9HO6x-98TA`;

  it("reads a base64url code without mangling its dashes", () => {
    expect(readOidcCompletion(REDIRECT)).toEqual({
      kind: "code",
      code: "LrWCGJ7VtU-DrGWM1ES9YsGn_rpDLitQJ9HO6x-98TA",
    });
  });

  it("accepts the session body the exchange actually returns", () => {
    const session = {
      token: "b8cb04ef07ec7dd81c9576692ae702bb8787780fed597e136f7de21706351760",
      expiresAt: 1789867831414,
      user: {
        id: 2,
        username: "ada",
        role: "admin",
        permissions: { accessSettings: true, accessPlaylists: true },
      },
    };
    expect(parseOidcSession(session)).toEqual(session);
  });
});
