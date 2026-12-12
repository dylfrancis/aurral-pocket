jest.mock("@/lib/api/health", () => ({
  checkServerLive: jest.fn(),
}));

jest.mock("@/lib/player/player", () => ({
  refreshQueueUrls: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: jest.fn(),
}));

jest.mock("@/lib/tailscale", () => ({
  startGateway: jest.fn(() => Promise.resolve("http://127.0.0.1:47862")),
  stopGateway: jest.fn(() => Promise.resolve()),
  waitForTailnet: jest.fn(() => Promise.resolve()),
}));

import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { useSaveClientCertificate } from "@/hooks/auth/use-save-client-certificate";
import { ApiError, getServerUrl, setBaseUrl } from "@/lib/api/client";
import { checkServerLive } from "@/lib/api/health";
import { refreshQueueUrls } from "@/lib/player/player";
import { startGateway, stopGateway, waitForTailnet } from "@/lib/tailscale";

const mockCheckServerLive = checkServerLive as jest.Mock;
const mockUseAuth = useAuth as jest.Mock;

const SERVER = "https://aurral.example.com";
const GATEWAY = "http://127.0.0.1:47862";
const CERTIFICATE = { id: "ab12", name: "Ada's iPhone", expiresAt: 1 };

let queryClient: QueryClient;
let saveClientCertificate: jest.Mock;

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function signedIn(auth: {
  tailscale?: object | null;
  clientCertificate?: object | null;
}) {
  mockUseAuth.mockReturnValue({
    serverUrl: SERVER,
    tailscale: null,
    clientCertificate: null,
    saveClientCertificate,
    ...auth,
  });
}

async function save(certificate: typeof CERTIFICATE | null) {
  const { result } = await renderHook(() => useSaveClientCertificate(), {
    wrapper,
  });
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current
      .mutateAsync(certificate)
      .catch((error: unknown) => error);
  });
  return outcome;
}

beforeEach(() => {
  jest.clearAllMocks();
  // No gc timers, or this file never lets Jest exit.
  queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  saveClientCertificate = jest.fn().mockResolvedValue(undefined);
  setBaseUrl(SERVER);
});

describe("useSaveClientCertificate", () => {
  it("keeps the certificate once the server answers through the gateway, and moves the queue there", async () => {
    signedIn({});
    let addressAtCheck = "";
    mockCheckServerLive.mockImplementation(async () => {
      addressAtCheck = getServerUrl();
    });

    await save(CERTIFICATE);

    expect(startGateway).toHaveBeenCalledWith(SERVER, {
      tailscale: null,
      certificate: CERTIFICATE,
    });
    expect(addressAtCheck).toBe(GATEWAY);
    expect(saveClientCertificate).toHaveBeenCalledWith(CERTIFICATE);
    // Queued songs were built for the server's own address.
    expect(refreshQueueUrls).toHaveBeenCalled();
  });

  it("goes back to the gateway with the saved certificate when the server still asks for it", async () => {
    signedIn({ clientCertificate: CERTIFICATE });
    mockCheckServerLive.mockRejectedValue(
      new ApiError(400, "This server asks for a client certificate.", {
        certificate: "needed",
      }),
    );

    const outcome = await save(null);

    expect(outcome).toBeInstanceOf(ApiError);
    expect(stopGateway).toHaveBeenCalled();
    expect(startGateway).toHaveBeenLastCalledWith(SERVER, {
      tailscale: null,
      certificate: CERTIFICATE,
    });
    expect(getServerUrl()).toBe(GATEWAY);
    expect(saveClientCertificate).not.toHaveBeenCalled();
    expect(refreshQueueUrls).not.toHaveBeenCalled();
  });

  it("waits for the tailnet when the certificate starts a Tailscale node again", async () => {
    signedIn({ tailscale: {} });
    mockCheckServerLive.mockResolvedValue(undefined);

    await save(CERTIFICATE);

    expect(
      (waitForTailnet as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(mockCheckServerLive.mock.invocationCallOrder[0]);
  });
});
