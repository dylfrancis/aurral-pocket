const mockRemoveAccount = jest.fn(() => Promise.resolve());
const mockRequestOidcLogout = jest.fn();
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    removeAccount: mockRemoveAccount,
    requestOidcLogout: mockRequestOidcLogout,
  }),
}));

jest.mock("@/lib/api/auth", () => ({
  logout: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/lib/storage", () => ({
  AppStorage: { getOidcLogoutUrl: jest.fn() },
}));

import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRemoveAccount } from "@/hooks/auth/use-remove-account";
import { logout } from "@/lib/api/auth";
import { AppStorage } from "@/lib/storage";

it("ends the server's and the SSO provider's sessions before forgetting the account", async () => {
  (AppStorage.getOidcLogoutUrl as jest.Mock).mockResolvedValue(
    "https://sso.example.com/logout",
  );
  const client = new QueryClient({
    defaultOptions: { mutations: { gcTime: 0 } },
  });
  const { result } = await renderHook(() => useRemoveAccount(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  await act(() => result.current.mutateAsync());

  expect(mockRequestOidcLogout).toHaveBeenCalledWith(
    "https://sso.example.com/logout",
  );
  // The request needs the token, which forgetting the account deletes.
  expect((logout as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
    mockRemoveAccount.mock.invocationCallOrder[0],
  );
});
