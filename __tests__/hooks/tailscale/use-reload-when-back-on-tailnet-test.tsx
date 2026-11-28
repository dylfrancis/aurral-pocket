let mockBack: (() => void) | null = null;
jest.mock("@/lib/tailscale", () => ({
  onBackOnTailnet: (callback: () => void) => {
    mockBack = callback;
    return () => {
      mockBack = null;
    };
  },
}));

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import { useReloadWhenBackOnTailnet } from "@/hooks/tailscale/use-reload-when-back-on-tailnet";

it("loads again what failed while the phone was off the tailnet", async () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await queryClient
    .fetchQuery({
      queryKey: ["while-signed-out"],
      queryFn: () => Promise.reject(new Error("needs-login")),
    })
    .catch(() => {});
  await queryClient.fetchQuery({
    queryKey: ["loaded"],
    queryFn: () => Promise.resolve("ok"),
  });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { unmount } = await renderHook(() => useReloadWhenBackOnTailnet(), {
    wrapper,
  });

  mockBack?.();

  expect(invalidate).toHaveBeenCalledTimes(1);
  const { predicate } = invalidate.mock.calls[0][0] as {
    predicate: (query: unknown) => boolean;
  };
  const cache = queryClient.getQueryCache();
  expect(predicate(cache.find({ queryKey: ["while-signed-out"] }))).toBe(true);
  expect(predicate(cache.find({ queryKey: ["loaded"] }))).toBe(false);

  await unmount();
  expect(mockBack).toBeNull();
  queryClient.clear();
});
