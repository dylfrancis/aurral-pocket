import type { TailscaleSettings } from "@/lib/types/tailscale";
import type { ClientCertificate } from "@/modules/tailscale/client-certificates";

/**
 * How the app reaches a server through its loopback gateway: over its own
 * Tailscale node, with a client certificate (mTLS), or both. With neither, it
 * reaches the server directly.
 */
export type GatewayRoute = {
  tailscale: TailscaleSettings | null;
  certificate: ClientCertificate | null;
};

export function needsGateway(route: GatewayRoute): boolean {
  return route.tailscale !== null || route.certificate !== null;
}
