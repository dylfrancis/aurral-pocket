import { api } from "./client";
import type { ConnectStatus } from "@/lib/types/auth";

/**
 * The server's remote access through Aurral Connect, and the addresses it
 * answers on at home. Admins only: anyone else gets a 403.
 */
export function getConnectStatus() {
  return api.get<ConnectStatus>("/connect", { timeout: 5_000 });
}
