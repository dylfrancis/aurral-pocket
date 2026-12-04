import { api, getServerUrl } from "./client";
import { setDateTimeFormat } from "@/lib/date-time";
import { queryClient } from "@/lib/query-client";
import { authKeys } from "@/lib/query-keys";
import type {
  HealthLiveResponse,
  HealthResponse,
  ServerFeature,
} from "@/lib/types/auth";

/**
 * The app contract version pocket is built against. Connect refuses a server
 * on any other, and scripts/check-api-contract.mjs fails when Aurral moves.
 */
export const SUPPORTED_API_VERSION = 2;

export function checkServerLive() {
  return api
    .get<HealthLiveResponse>("/health/live", { timeout: 10_000 })
    .then((r) => r.data);
}

/**
 * Bootstrap payload for the configured server. Every response carries the
 * server's date and time setting, so adopt it here rather than in each caller.
 *
 * Reads `/health/bootstrap`, not `/health`: only bootstrap is part of the app
 * contract, and `/health` adds and drops fields between releases.
 */
export function getServerHealth() {
  // The sign-in screen waits on this to choose between SSO and the password
  // form, so a server that never answers falls back to the form within 10 s.
  return api
    .get<HealthResponse>("/health/bootstrap", { timeout: 10_000 })
    .then((r) => {
      setDateTimeFormat(r.data.dateTimeFormat);
      return r.data;
    });
}

/** The configured server's bootstrap, from the cache while under a minute old. */
export function fetchServerHealth() {
  return queryClient.fetchQuery({
    queryKey: authKeys.health(getServerUrl()),
    queryFn: getServerHealth,
    staleTime: 60_000,
    retry: false,
  });
}

/**
 * Whether the configured server listed `feature` in the bootstrap last
 * fetched. False until one has been.
 */
export function serverListsFeature(feature: ServerFeature): boolean {
  const health = queryClient.getQueryData<HealthResponse>(
    authKeys.health(getServerUrl()),
  );
  return health?.api?.features.includes(feature) ?? false;
}
