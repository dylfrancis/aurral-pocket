import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { onBackOnTailnet } from "@/lib/tailscale";

/**
 * Loads again what failed while the phone was off the tailnet, as when
 * Tailscale needed signing in again.
 */
export function useReloadWhenBackOnTailnet() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onBackOnTailnet(() => {
        void queryClient.invalidateQueries({
          predicate: (query) => query.state.status === "error",
        });
      }),
    [queryClient],
  );
}
