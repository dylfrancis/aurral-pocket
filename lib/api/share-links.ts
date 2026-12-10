import { api } from "./client";

type ShareTrack = { title: string; artistName: string; albumTitle?: string };

type PlainShareResponse = {
  link?: { url?: unknown; shareFiles?: unknown; expiresAt?: unknown };
};

const SHARE_URL = /^https:\/\/aurral\.org\/s\/s[A-Za-z0-9_-]{15}$/;

/**
 * A public aurral.org page for a song, with its details only: no files, and
 * no end date. Null when the server answers with any other kind of link.
 */
export async function createTrackShareLink(
  track: ShareTrack,
): Promise<string | null> {
  const shared = await api.post<PlainShareResponse>("/share-links/plain", {
    manifest: { kind: "track", ...track, tracks: [track] },
  });
  const link = shared?.link;
  return link?.shareFiles === false &&
    link.expiresAt === null &&
    typeof link.url === "string" &&
    SHARE_URL.test(link.url)
    ? link.url
    : null;
}
