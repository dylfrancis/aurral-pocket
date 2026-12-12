import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { currentSession, setBaseUrl } from "@/lib/api/client";
import { checkServerLive } from "@/lib/api/health";
import type { ClientCertificate } from "@/lib/client-certificates";
import { needsGateway, type GatewayRoute } from "@/lib/gateway-route";
import { refreshQueueUrls } from "@/lib/player/player";
import { startGateway, stopGateway, waitForTailnet } from "@/lib/tailscale";

/**
 * Shows the server another client certificate, or none. The server has to
 * answer with the change before it's kept: a certificate it refuses would
 * otherwise cut the app off from it.
 */
export function useSaveClientCertificate() {
  const {
    serverUrl,
    tailscale,
    clientCertificate: saved,
    saveClientCertificate,
  } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (certificate: ClientCertificate | null) => {
      if (!serverUrl) throw new Error("No server to show it to.");
      const session = currentSession();
      const reachBy = async (route: GatewayRoute) => {
        // Another account opened meanwhile has the gateway now.
        if (currentSession() !== session) throw new Error("Cancelled.");
        if (needsGateway(route)) {
          const gateway = await startGateway(serverUrl, route);
          if (currentSession() === session) setBaseUrl(gateway);
        } else {
          await stopGateway();
          if (currentSession() === session) setBaseUrl(serverUrl);
        }
      };
      try {
        await reachBy({ tailscale, certificate });
        // A new certificate starts the node again.
        if (tailscale) await waitForTailnet();
        await checkServerLive();
        if (currentSession() !== session) throw new Error("Cancelled.");
      } catch (error) {
        if (currentSession() === session) {
          await reachBy({ tailscale, certificate: saved }).catch(() => {});
        }
        throw error;
      }
      await saveClientCertificate(certificate);
    },
    onSuccess: () => {
      // Queued songs still name the address the app reached the server at,
      // straight or through the gateway, before.
      void refreshQueueUrls();
      // Only what failed, which the server may have turned away.
      void queryClient.invalidateQueries({
        predicate: (query) => query.state.status === "error",
      });
    },
  });
}
