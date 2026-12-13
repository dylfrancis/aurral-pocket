import type {
  ShareAvailability,
  ShareExpiry,
  ShareKind,
  ShareManifest,
  ShareRefs,
  SharedLink,
  ShareTunnel,
} from "@/lib/api/share-links";
import { formatDate, formatTime } from "@/lib/date-time";
import {
  libraryIdsOf,
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
  type PlayerTrack,
} from "@/lib/player/track-item";

/** The picture at the top of the share sheet, as the item's own sheet draws it. */
export type ShareArt =
  | { type: "album" | "artist"; mbid: string | null; coverUrl?: string | null }
  | {
      type: "playlist";
      id: string;
      name: string;
      artworkRevision?: number;
      trackCount?: number;
    }
  | { type: "editorial"; name: string; coverUrl?: string | null };

/** What the share sheet shares, and how its header shows it. */
export type ShareTarget = {
  refs: ShareRefs;
  manifest: ShareManifest;
  name: string;
  caption: string | null;
  art: ShareArt;
};

export type ShareSong = {
  title: string;
  artistName: string;
  albumTitle?: string | null;
  trackMbid?: string | null;
  albumMbid?: string | null;
  artistMbid?: string | null;
  libraryTrackId?: string | null;
  libraryAlbumId?: string | null;
  durationMs?: number | null;
  coverUrl?: string | null;
};

export const KIND_NAMES: Record<ShareKind, string> = {
  track: "song",
  album: "album",
  artist: "artist",
  playlist: "playlist",
};

const KIND_LABELS: Record<ShareKind, string> = {
  track: "Song",
  album: "Album",
  artist: "Artist",
  playlist: "Playlist",
};

export const EXPIRY_OPTIONS: readonly { value: ShareExpiry; label: string }[] =
  [
    { value: "1d", label: "1 Day" },
    { value: "7d", label: "7 Days" },
    { value: "30d", label: "30 Days" },
    { value: "never", label: "Never" },
  ];

export const DEFAULT_EXPIRY: ShareExpiry = "7d";

const trimmed = (value: string | null | undefined) =>
  value?.trim() || undefined;

function withoutMissingRefs(refs: ShareRefs): ShareRefs {
  return Object.fromEntries(
    Object.entries(refs).filter(([, value]) => !!value),
  ) as ShareRefs;
}

/** Null without a title and artist, which aurral.org needs. */
export function songShareTarget(song: ShareSong): ShareTarget | null {
  const title = trimmed(song.title);
  const artistName = trimmed(song.artistName);
  if (!title || !artistName) return null;
  const albumTitle = trimmed(song.albumTitle) ?? null;
  const ids = {
    trackMbid: trimmed(song.trackMbid) ?? null,
    albumMbid: trimmed(song.albumMbid) ?? null,
    artistMbid: trimmed(song.artistMbid) ?? null,
  };
  return {
    refs: withoutMissingRefs({
      kind: "track",
      libraryTrackId: trimmed(song.libraryTrackId),
      libraryAlbumId: trimmed(song.libraryAlbumId),
      trackMbid: ids.trackMbid ?? undefined,
      albumMbid: ids.albumMbid ?? undefined,
      artistMbid: ids.artistMbid ?? undefined,
      title,
      artistName,
      albumTitle: albumTitle ?? undefined,
    }),
    manifest: {
      kind: "track",
      title,
      artistName,
      albumTitle,
      ...ids,
      tracks: [
        {
          title,
          artistName,
          albumTitle,
          ...ids,
          durationMs: song.durationMs || null,
        },
      ],
    },
    name: title,
    caption: artistName,
    art: { type: "album", mbid: ids.albumMbid, coverUrl: song.coverUrl },
  };
}

/** The player's stand-ins for a missing name never go on a public page. */
export function playerTrackShareTarget(item: PlayerTrack): ShareTarget | null {
  return songShareTarget({
    title: item.title,
    artistName: item.artist === UNKNOWN_ARTIST ? "" : item.artist,
    albumTitle: item.album === UNKNOWN_ALBUM ? null : item.album,
    trackMbid: item.trackMbid,
    albumMbid: item.albumMbid,
    artistMbid: item.artistMbid,
    ...libraryIdsOf(item.streamPath),
    durationMs: item.duration > 0 ? Math.round(item.duration * 1000) : null,
    coverUrl: item.coverPath,
  });
}

/** Sent without tracks: on a user account's link, Aurral lists the Library's. */
export function albumShareTarget(album: {
  title: string;
  artistName: string;
  albumMbid?: string | null;
  artistMbid?: string | null;
  libraryAlbumId?: string | null;
  coverUrl?: string | null;
}): ShareTarget | null {
  const title = trimmed(album.title);
  const artistName = trimmed(album.artistName);
  if (!title || !artistName) return null;
  const albumMbid = trimmed(album.albumMbid) ?? null;
  const artistMbid = trimmed(album.artistMbid) ?? null;
  return {
    refs: withoutMissingRefs({
      kind: "album",
      libraryAlbumId: trimmed(album.libraryAlbumId),
      albumMbid: albumMbid ?? undefined,
      artistMbid: artistMbid ?? undefined,
      title,
      artistName,
    }),
    manifest: {
      kind: "album",
      title,
      artistName,
      albumMbid,
      artistMbid,
      tracks: [],
    },
    name: title,
    caption: artistName,
    art: { type: "album", mbid: albumMbid, coverUrl: album.coverUrl },
  };
}

export function artistShareTarget(artist: {
  name: string;
  artistMbid?: string | null;
  libraryArtistId?: string | null;
  coverUrl?: string | null;
}): ShareTarget | null {
  const name = trimmed(artist.name);
  if (!name) return null;
  const artistMbid = trimmed(artist.artistMbid) ?? null;
  return {
    refs: withoutMissingRefs({
      kind: "artist",
      libraryArtistId: trimmed(artist.libraryArtistId),
      artistMbid: artistMbid ?? undefined,
      artistName: name,
    }),
    manifest: {
      kind: "artist",
      title: name,
      artistName: name,
      artistMbid,
      tracks: [],
    },
    name,
    caption: null,
    art: { type: "artist", mbid: artistMbid, coverUrl: artist.coverUrl },
  };
}

/**
 * Aurral builds a playlist's tracks from the playlist itself. A Discover
 * playlist shares its Library copy, under its own artwork.
 */
export function playlistShareTarget(
  playlist: {
    id: string;
    name: string;
    trackCount?: number | null;
    artworkRevision?: number;
  },
  editorialArt?: { coverUrl?: string | null },
): ShareTarget | null {
  const name = trimmed(playlist.name);
  if (!name || !playlist.id) return null;
  const count = playlist.trackCount;
  return {
    refs: { kind: "playlist", playlistId: playlist.id, title: name },
    manifest: { kind: "playlist", title: name, tracks: [] },
    name,
    caption:
      count == null
        ? "Playlist"
        : `Playlist · ${count} ${count === 1 ? "song" : "songs"}`,
    art: editorialArt
      ? { type: "editorial", name, coverUrl: editorialArt.coverUrl }
      : {
          type: "playlist",
          id: playlist.id,
          name,
          artworkRevision: playlist.artworkRevision,
          trackCount: count ?? undefined,
        },
  };
}

/**
 * Whether Share My Files can go on, and the line under it saying what it
 * shares or why it can't.
 */
export function fileSharing(
  kind: ShareKind,
  availability: ShareAvailability,
): { canShareFiles: boolean; hint: string } {
  const count = availability.trackCount;
  if (count === 0) {
    return {
      canShareFiles: false,
      hint: `Nothing from this ${KIND_NAMES[kind]} is in your Library yet.`,
    };
  }
  if (!availability.tunnelAvailable) {
    return {
      canShareFiles: false,
      hint: "Install cloudflared on your server to share playback.",
    };
  }
  const what =
    kind === "track"
      ? "this song"
      : `${count} ${count === 1 ? "song" : "songs"}`;
  return {
    canShareFiles: true,
    hint: `Anyone with the link can play ${what}. Your server address stays hidden.`,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(at: number) {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function describeFiles(link: SharedLink, now: number): string | null {
  if (!link.shareFiles) return null;
  if (link.expiresAt == null) return "Files never expire";
  if (link.expiresAt <= now) return "Files expired";
  const end = new Date(link.expiresAt);
  const days = Math.round(
    (startOfDay(link.expiresAt) - startOfDay(now)) / DAY_MS,
  );
  const time = formatTime(end, { hour: "numeric", minute: "2-digit" });
  if (days === 0) return `Files expire today at ${time}`;
  if (days === 1) return `Files expire tomorrow at ${time}`;
  return `Files until ${formatDate(end, { month: "short", day: "numeric" })}`;
}

/** A Shared Links row's second line. */
export function describeSharedLink(link: SharedLink, now: number): string {
  return [
    KIND_LABELS[link.kind] ?? "Link",
    link.artistName && link.kind !== "artist" ? link.artistName : null,
    link.kind === "playlist" ? "Updates daily" : null,
    describeFiles(link, now),
    link.allowDownload ? "Downloads allowed" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A file link that still plays, which the tunnel has to serve. */
export function hasLiveFiles(links: SharedLink[], now: number): boolean {
  return links.some(
    (link) =>
      link.shareFiles && (link.expiresAt == null || link.expiresAt > now),
  );
}

/** Shown while live file links can't play, for each state that stops them. */
export const TUNNEL_NOTES: Partial<Record<ShareTunnel, string>> = {
  starting: "Connecting your links to aurral.org…",
  unreachable: "Links can't play yet. Retrying the connection to aurral.org.",
  unavailable: "Install cloudflared on your server to make links play.",
};

export function stopWording(link: SharedLink) {
  if (link.kind === "playlist") {
    return {
      action: "Stop Sharing",
      title: `Stop Sharing “${link.title}”?`,
      message: "The link stops working.",
      confirm: "Stop Sharing",
      done: `Stopped sharing ${link.title}`,
    };
  }
  return {
    action: "Stop Sharing Files",
    title: `Stop Sharing Files for “${link.title}”?`,
    message: `Its files stop playing right away. The link keeps working, with the ${KIND_NAMES[link.kind]}'s details only.`,
    confirm: "Stop Files",
    done: `Stopped sharing files for ${link.title}`,
  };
}
