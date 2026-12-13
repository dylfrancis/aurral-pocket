import { api } from "./client";

export type ShareKind = "track" | "album" | "artist" | "playlist";

/** What Aurral finds the shared item by in the Library, as the web sends it. */
export type ShareRefs = {
  kind: ShareKind;
  libraryTrackId?: string;
  trackMbid?: string;
  libraryAlbumId?: string;
  albumMbid?: string;
  libraryArtistId?: string;
  artistMbid?: string;
  playlistId?: string;
  title?: string;
  artistName?: string;
  albumTitle?: string;
};

export type ShareTrack = {
  title: string;
  artistName: string;
  albumTitle?: string | null;
  trackMbid?: string | null;
  albumMbid?: string | null;
  artistMbid?: string | null;
  releaseMbid?: string | null;
  durationMs?: number | null;
  trackNumber?: number | null;
  discNumber?: number | null;
};

/**
 * The details aurral.org shows. On a user account's link, Aurral fills an
 * album's or artist's empty tracks from the Library, and a playlist's always.
 */
export type ShareManifest = {
  kind: ShareKind;
  title: string;
  artistName?: string;
  albumTitle?: string | null;
  trackMbid?: string | null;
  albumMbid?: string | null;
  artistMbid?: string | null;
  tracks: ShareTrack[];
};

export type ShareExpiry = "1d" | "7d" | "30d" | "never";

export type ShareAvailability = {
  /** The Library tracks whose files a link could play. */
  trackCount: number;
  /** False when the server has no cloudflared to serve the files. */
  tunnelAvailable: boolean;
};

export type CreatedShareLink = {
  url: string;
  shareFiles: boolean;
  /** Milliseconds since the epoch. Null when file access never ends. */
  expiresAt: number | null;
};

/** A file or playlist link, which Aurral keeps until it's stopped. */
export type SharedLink = CreatedShareLink & {
  id: string;
  kind: ShareKind;
  title: string;
  artistName: string;
  allowDownload: boolean;
  createdAt: number;
};

/** Whether aurral.org can reach the server's files for a link to play them. */
export type ShareTunnel =
  "off" | "starting" | "online" | "unreachable" | "unavailable";

export type SharedLinks = { links: SharedLink[]; tunnel: ShareTunnel };

type RawSharedLink = Omit<SharedLink, "id"> & { id: string | number };

export async function getShareAvailability(
  refs: ShareRefs,
  signal?: AbortSignal,
): Promise<ShareAvailability> {
  const data = await api.get<{
    trackCount?: number;
    tunnelAvailable?: boolean;
  }>("/share-links/availability", { params: refs, signal });
  return {
    trackCount: data?.trackCount ?? 0,
    tunnelAvailable: data?.tunnelAvailable !== false,
  };
}

/**
 * Without its files, the link shows only the details and never ends, and
 * Aurral keeps no record of it unless it's a playlist's.
 */
export async function createShareLink(input: {
  refs: ShareRefs;
  manifest: ShareManifest;
  shareFiles: boolean;
  allowDownload: boolean;
  expiresIn: ShareExpiry;
}): Promise<CreatedShareLink> {
  const { refs, ...options } = input;
  const data = await api.post<LinkResponse>("/share-links", {
    ...refs,
    ...options,
  });
  return createdLink(data);
}

/** A details-only link, for an account the server can't keep links for. */
export async function createPlainShareLink(
  manifest: ShareManifest,
): Promise<CreatedShareLink> {
  const data = await api.post<LinkResponse>("/share-links/plain", {
    manifest,
  });
  return createdLink(data);
}

type LinkResponse = {
  link?: { url?: unknown; shareFiles?: unknown; expiresAt?: unknown };
};

function createdLink(data: LinkResponse | undefined): CreatedShareLink {
  const link = data?.link;
  if (typeof link?.url !== "string") {
    throw new Error("Aurral sent no link back. Try again.");
  }
  return {
    url: link.url,
    shareFiles: link.shareFiles === true,
    expiresAt: typeof link.expiresAt === "number" ? link.expiresAt : null,
  };
}

export async function getSharedLinks(
  signal?: AbortSignal,
): Promise<SharedLinks> {
  const data = await api.get<{ links?: RawSharedLink[]; tunnel?: ShareTunnel }>(
    "/share-links",
    { signal },
  );
  return {
    links: (data?.links ?? []).map((link) => ({
      ...link,
      id: String(link.id),
    })),
    tunnel: data?.tunnel ?? "off",
  };
}

/**
 * Ends a link's file access. A song, album or artist link keeps its details
 * on aurral.org; a playlist link stops working.
 */
export async function stopSharedLink(id: string): Promise<void> {
  await api.delete(`/share-links/${encodeURIComponent(id)}`);
}

type ShareTrackDetails = {
  title: string;
  artistName: string;
  albumTitle?: string;
};

const SHARE_URL = /^https:\/\/aurral\.org\/s\/s[A-Za-z0-9_-]{15}$/;

/**
 * A public aurral.org page for a song, with its details only: no files, and
 * no end date. Null when the server answers with any other kind of link.
 */
export async function createTrackShareLink(
  track: ShareTrackDetails,
): Promise<string | null> {
  const shared = await api.post<LinkResponse>("/share-links/plain", {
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
