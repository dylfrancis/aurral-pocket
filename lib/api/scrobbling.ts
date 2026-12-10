import { api } from "./client";
import type { ScrobbleProvider, ScrobbleStatus } from "@/lib/types/scrobbling";

// Each call names its path in full: the API contract check reads the paths
// from this file, and a `${provider}` segment would be probed as a stand-in id.

export async function getScrobbleStatus() {
  return api.get<ScrobbleStatus>("/scrobbling/status");
}

/** Koito's link uses the Koito URL saved in the account's listening history. */
export async function linkScrobbler(provider: ScrobbleProvider, token: string) {
  return provider === "listenbrainz"
    ? api.put<ScrobbleLink>("/scrobbling/listenbrainz/link", { token })
    : api.put<ScrobbleLink>("/scrobbling/koito/link", { token });
}

export async function unlinkScrobbler(provider: ScrobbleProvider) {
  if (provider === "listenbrainz")
    await api.delete("/scrobbling/listenbrainz/link");
  else await api.delete("/scrobbling/koito/link");
}

type ScrobbleLink = { connected: true; displayName: string | null };
