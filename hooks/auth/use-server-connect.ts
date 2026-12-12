import { useMutation } from "@tanstack/react-query";
import { FIRST_ACCOUNT_ID, activeAccountId } from "@/lib/account-scope";
import { currentSession, setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import {
  checkServerLive,
  getServerHealth,
  SUPPORTED_API_VERSION,
} from "@/lib/api/health";
import type { ClientCertificate } from "@/lib/client-certificates";
import { startGateway, stopGateway, waitForTailnet } from "@/lib/tailscale";
import type { TailscaleSettings } from "@/lib/types/tailscale";

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

type ServerConnection = {
  url: string;
  /** Applied before the health check, which a proxy refuses without them. */
  headers: Record<string, string>;
  /** Reach the server through the app's own Tailscale node. */
  tailscale?: { authKey?: string; controlURL?: string } | null;
  /** Show the server this certificate, through the app's own gateway. */
  certificate?: ClientCertificate | null;
  /** Aborts joining the tailnet, as when the sheet closes. */
  signal?: AbortSignal;
};

/**
 * Checks a server pocket can use. Saving it is the caller's, with setServer:
 * that leaves the Get Started page, which has to close its sheet first.
 */
export function useServerConnect() {
  return useMutation({
    mutationFn: async ({
      url,
      headers,
      tailscale,
      certificate = null,
      signal,
    }: ServerConnection) => {
      const normalized = normalizeUrl(url);
      const session = currentSession();
      // Cancelled meanwhile, another account has the API client.
      const stillConnecting = () => {
        if (currentSession() !== session) throw new Error("Cancelled.");
      };
      setCustomHeaders(headers);
      try {
        let settings: TailscaleSettings | null = null;
        if (tailscale) {
          const account = activeAccountId();
          settings = {
            ...(tailscale.controlURL
              ? { controlURL: tailscale.controlURL }
              : {}),
            ...(account === FIRST_ACCOUNT_ID ? {} : { node: account }),
          };
        }
        if (settings || certificate) {
          const gateway = await startGateway(
            normalized,
            { tailscale: settings, certificate },
            tailscale?.authKey,
          );
          stillConnecting();
          setBaseUrl(gateway);
          if (tailscale) {
            await waitForTailnet({ signal, usingAuthKey: !!tailscale.authKey });
          }
        } else {
          // A gateway left by an earlier try mustn't fail this connect.
          await stopGateway().catch(() => {});
          stillConnecting();
          setBaseUrl(normalized);
        }
        stillConnecting();
        await checkServerLive();
        stillConnecting();
        const health = await getServerHealth();
        stillConnecting();
        // Any other contract version renames or drops fields pocket reads, so
        // refuse the server instead of misreading its responses.
        if (health.api && health.api.version > SUPPORTED_API_VERSION) {
          throw new Error(
            "This server is newer than Aurral Pocket supports. Update the app and try again.",
          );
        }
        if (health.api && health.api.version < SUPPORTED_API_VERSION) {
          throw new Error(
            "This server runs an older Aurral than Aurral Pocket supports. Update Aurral and try again.",
          );
        }
        return {
          url: normalized,
          health,
          headers,
          tailscale: settings,
          certificate,
        };
      } catch (error) {
        if (currentSession() === session) {
          setBaseUrl("");
          setCustomHeaders({});
          // The node keeps its keys, so trying again needs no new sign-in.
          void stopGateway().catch(() => {});
        }
        throw error;
      }
    },
  });
}
