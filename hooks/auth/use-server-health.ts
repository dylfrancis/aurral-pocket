import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { serverHealthQueryOptions } from "@/lib/server-health";

/**
 * Health for the configured server. Safe before sign-in: an unauthenticated
 * caller still gets the bootstrap fields, including whether OIDC is configured.
 */
export function useServerHealth() {
  const { serverUrl } = useAuth();

  return useQuery({
    ...serverHealthQueryOptions(serverUrl ?? ""),
    enabled: !!serverUrl,
  });
}
