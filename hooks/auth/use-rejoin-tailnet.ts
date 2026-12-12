import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { rejoinTailnet } from "@/lib/tailscale";

/**
 * Puts this phone back on the tailnet with a new auth key, as after its node
 * key expired, without signing out of Aurral.
 */
export function useRejoinTailnet() {
  const { serverUrl, tailscale, clientCertificate } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (authKey: string) => {
      if (!serverUrl || !tailscale) {
        throw new Error("This server isn't reached through Tailscale.");
      }
      await rejoinTailnet(
        serverUrl,
        { tailscale, certificate: clientCertificate },
        authKey,
      );
    },
    onSuccess: () => {
      // What failed while the phone was off the tailnet.
      void queryClient.invalidateQueries({
        predicate: (query) => query.state.status === "error",
      });
    },
  });
}
