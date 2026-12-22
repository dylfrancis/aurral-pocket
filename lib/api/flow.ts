import { api, customHeadersFor } from "./client";
import type {
  Flow,
  FlowJob,
  FlowJobStatus,
  FlowPayload,
  FlowStatusSnapshot,
  FlowTemplate,
  PlaylistCoverPick,
  PlaylistCoverStyle,
  PlaylistImportSource,
  PlaylistMember,
  PlaylistRecommendations,
  SharedPlaylist,
  SharedPlaylistTrack,
  WorkerSettings,
} from "@/lib/types/flow";

// Aurral 2.0 remounted the weekly-flow router at /api/playlists
// (`backend/server.js`: app.use("/api/playlists", weeklyFlowRouter)). The old
// /api/weekly-flow prefix still answers, but only as a 308 redirect shim — that
// costs a round-trip on every flow request and there is no guarantee upstream
// keeps it. Everything here targets the real mount.
const FLOW = "/playlists";

export async function getFlowStatus(): Promise<FlowStatusSnapshot> {
  return api.get<FlowStatusSnapshot>(`${FLOW}/status`);
}

/**
 * Per-playlist track jobs. The status snapshot stopped carrying a `jobs`
 * array in Aurral cc9dc1d5; this endpoint is the only source for a flow's
 * tracks. It also serves static playlists, ordered by their track order.
 */
export async function getPlaylistJobs(playlistId: string): Promise<FlowJob[]> {
  return api.get<FlowJob[]>(`${FLOW}/jobs/${encodeURIComponent(playlistId)}`);
}

/**
 * Ids of the static playlists that already hold the track, matched the way
 * the server matches an append.
 */
export async function getPlaylistsContaining(
  track: SharedPlaylistTrack,
): Promise<string[]> {
  const { playlists } = await api.get<{
    playlists: { id: string; jobId: string | null }[];
  }>(`${FLOW}/containing`, {
    params: {
      artistName: track.artistName,
      trackName: track.trackName,
      albumName: track.albumName,
      artistMbid: track.artistMbid,
      albumMbid: track.albumMbid,
      trackMbid: track.trackMbid,
      releaseYear: track.releaseYear,
    },
  });
  return playlists.map((playlist) => playlist.id);
}

export async function getWorkerSettings(): Promise<WorkerSettings> {
  return api.get<WorkerSettings>(`${FLOW}/worker/settings`);
}

export async function updateWorkerSettings(
  settings: Partial<WorkerSettings>,
): Promise<WorkerSettings> {
  const saved = await api.put<{ success: boolean; settings: WorkerSettings }>(
    `${FLOW}/worker/settings`,
    settings,
  );
  return saved.settings;
}

export async function createFlow(payload: FlowPayload): Promise<Flow> {
  const { flow } = await api.post<{ success: boolean; flow: Flow }>(
    `${FLOW}/flows`,
    payload,
  );
  return flow;
}

export async function getFlowTemplates(): Promise<FlowTemplate[]> {
  const { templates } = await api.get<{ templates: FlowTemplate[] }>(
    `${FLOW}/flow-templates`,
  );
  return templates;
}

/** Named `name` in place of the template's, which another flow may have. */
export async function createFlowFromTemplate(
  templateId: string,
  name: string,
): Promise<Flow> {
  const { flow } = await api.post<{ success: boolean; flow: Flow }>(
    `${FLOW}/flows`,
    { templateId, name },
  );
  return flow;
}

export async function updateFlow(
  flowId: string,
  payload: Partial<FlowPayload>,
): Promise<Flow> {
  const { flow } = await api.put<{ success: boolean; flow: Flow }>(
    `${FLOW}/flows/${flowId}`,
    payload,
  );
  return flow;
}

export async function deleteFlow(flowId: string): Promise<void> {
  await api.delete(`${FLOW}/flows/${flowId}`);
}

export async function setFlowEnabled(
  flowId: string,
  enabled: boolean,
): Promise<void> {
  await api.put(`${FLOW}/flows/${flowId}/enabled`, { enabled });
}

export async function startFlow(flowId: string, limit?: number): Promise<void> {
  await api.post(`${FLOW}/start/${flowId}`, limit ? { limit } : {});
}

/**
 * Answers 409, with a message naming the sources to set up, when no download
 * source is configured.
 */
export async function downloadSavedFlowTracks(flowId: string): Promise<void> {
  await api.post(`${FLOW}/flows/${flowId}/download`);
}

/** Downloads a `saved` track, or searches again for any other finished one. */
export async function researchFlowTrack(
  flowId: string,
  jobId: string,
): Promise<void> {
  await api.post(`${FLOW}/flows/${flowId}/tracks/${jobId}/research`);
}

export async function convertFlowToStaticPlaylist(
  flowId: string,
  name?: string,
): Promise<SharedPlaylist> {
  const { playlist } = await api.post<{
    success: boolean;
    playlist: SharedPlaylist;
  }>(`${FLOW}/flows/${flowId}/static-playlist`, name ? { name } : {});
  return playlist;
}

/**
 * Static-playlist changes run on the server's operation queue. The response
 * carries ids only; the new state arrives in the status once it has run.
 */
export type QueuedSharedPlaylistOperation = {
  playlistId: string;
  operationId: string;
};

export async function createSharedPlaylist(payload: {
  name: string;
  tracks?: SharedPlaylistTrack[];
}): Promise<QueuedSharedPlaylistOperation> {
  const queued = await api.post<{
    success: boolean;
    playlistId: string;
    queued: boolean;
    operationId: string;
  }>(`${FLOW}/static-playlists`, payload);
  return { playlistId: queued.playlistId, operationId: queued.operationId };
}

/** The server skips tracks the playlist already contains. */
export async function addSharedPlaylistTracks(
  playlistId: string,
  tracks: SharedPlaylistTrack[],
): Promise<QueuedSharedPlaylistOperation> {
  const queued = await api.post<{
    success: boolean;
    playlistId: string;
    queued: boolean;
    operationId: string;
  }>(`${FLOW}/static-playlists/${playlistId}/tracks`, { tracks });
  return { playlistId: queued.playlistId, operationId: queued.operationId };
}

/**
 * Up to 30 songs that fit the playlist, none of them already in it. The server
 * keeps a set for 10 minutes; `refresh` asks for a new one.
 */
export async function getPlaylistRecommendations(
  playlistId: string,
  { refresh }: { refresh: boolean },
): Promise<PlaylistRecommendations> {
  return api.get<PlaylistRecommendations>(
    `${FLOW}/static-playlists/${playlistId}/recommendations`,
    { params: { limit: 30, ...(refresh && { refresh: 1 }) } },
  );
}

/**
 * Owner only. Sending `tracks` here answers 409 once the playlist has
 * collaborators, so songs change through the track routes below instead.
 */
export async function updateSharedPlaylist(
  playlistId: string,
  payload: {
    name?: string;
    importSource?: Partial<
      Pick<PlaylistImportSource, "syncEnabled" | "syncIntervalHours">
    > & { keepRemovedTracks?: boolean };
  },
): Promise<QueuedSharedPlaylistOperation> {
  const queued = await api.put<{
    success: boolean;
    playlistId: string;
    queued: boolean;
    operationId: string;
  }>(`${FLOW}/static-playlists/${playlistId}`, payload);
  return { playlistId: queued.playlistId, operationId: queued.operationId };
}

/**
 * Puts the listed songs in this order, in the places they already hold. A song
 * left out keeps its place. Synchronous, and open to collaborators.
 */
export async function reorderSharedPlaylistTracks(
  playlistId: string,
  jobIds: string[],
): Promise<void> {
  await api.put(`${FLOW}/static-playlists/${playlistId}/track-order`, {
    jobIds,
  });
}

/** Queued, and open to collaborators. */
export async function removeSharedPlaylistTracks(
  playlistId: string,
  jobIds: string[],
): Promise<void> {
  await api.post(`${FLOW}/static-playlists/${playlistId}/track-removals`, {
    jobIds,
  });
}

/**
 * Queued: the server answers before it deletes anything. `deleteTracks` also
 * deletes the songs it downloaded for the playlist, except those starred or in
 * other playlists. It needs a delete permission, and a smart playlist's songs
 * always stay.
 */
export async function deleteSharedPlaylist(
  playlistId: string,
  { deleteTracks = false }: { deleteTracks?: boolean } = {},
): Promise<void> {
  await api.delete(`${FLOW}/static-playlists/${playlistId}`, {
    params: deleteTracks ? { deleteTracks: true } : undefined,
  });
}

export async function deleteSharedPlaylistTrack(
  playlistId: string,
  jobId: string,
): Promise<void> {
  await api.delete(`${FLOW}/static-playlists/${playlistId}/tracks/${jobId}`);
}

/** The server answers 409 while the track is pending or downloading. */
export async function researchSharedPlaylistTrack(
  playlistId: string,
  jobId: string,
): Promise<void> {
  await api.post(
    `${FLOW}/static-playlists/${playlistId}/tracks/${jobId}/research`,
  );
}

export type FlowAuthedSource = {
  uri: string;
  headers?: Record<string, string>;
};

function authedSource(uri: string, token: string | null): FlowAuthedSource {
  const headers = customHeadersFor(uri);
  if (token) headers.Authorization = `Bearer ${token}`;
  return Object.keys(headers).length > 0 ? { uri, headers } : { uri };
}

/** The player adds the session token. */
export function getFlowStreamPath(jobId: string): string {
  return `${FLOW}/stream/${encodeURIComponent(jobId)}`;
}

/** The file a download awaiting review holds, until it's approved or denied. */
export function getStagingStreamPath(jobId: string): string {
  return `${FLOW}/staging-stream/${encodeURIComponent(jobId)}`;
}

/** Server-relative, as a queued track's `coverPath` is. */
export function getFlowArtworkPath(
  playlistId: string,
  artworkRevision?: number,
): string {
  const version = artworkRevision != null ? `?v=${artworkRevision}` : "";
  return `/api${FLOW}/artwork/${encodeURIComponent(playlistId)}${version}`;
}

/**
 * The URL is expo-image's cache key, so the artwork revision goes in it and
 * a regenerated or uploaded cover replaces the cached one.
 */
export function getFlowArtworkSource(
  playlistId: string,
  token: string | null,
  artworkRevision?: number,
): FlowAuthedSource {
  const base = api.defaults.baseURL;
  const version = artworkRevision != null ? `?v=${artworkRevision}` : "";
  return authedSource(
    `${base}${FLOW}/artwork/${encodeURIComponent(playlistId)}${version}`,
    token,
  );
}

/** Owner only. */
export async function setPlaylistRecordHistory(
  playlistId: string,
  enabled: boolean,
): Promise<void> {
  await api.put(`${FLOW}/static-playlists/${playlistId}/record-history`, {
    enabled,
  });
}

/** Owner only. Pocket shows no availability; the web's playlist page does. */
export async function setPlaylistTrackAvailability(
  playlistId: string,
  enabled: boolean,
): Promise<void> {
  await api.put(`${FLOW}/static-playlists/${playlistId}/track-availability`, {
    enabled,
  });
}

/** Who the owner could add: people on this server not on the playlist yet. */
export async function getPlaylistPeople(
  playlistId: string,
): Promise<PlaylistMember[]> {
  const { people } = await api.get<{ people: PlaylistMember[] }>(
    `${FLOW}/static-playlists/${playlistId}/people`,
  );
  return people;
}

export async function addPlaylistMember(
  playlistId: string,
  username: string,
): Promise<PlaylistMember[]> {
  const { members } = await api.post<{ members: PlaylistMember[] }>(
    `${FLOW}/static-playlists/${playlistId}/members`,
    { username },
  );
  return members;
}

/** The owner removes anyone; a collaborator removes only themselves, to leave. */
export async function removePlaylistMember(
  playlistId: string,
  userId: number,
): Promise<PlaylistMember[]> {
  const { members } = await api.delete<{ members: PlaylistMember[] }>(
    `${FLOW}/static-playlists/${playlistId}/members/${userId}`,
  );
  return members;
}

/**
 * The signed-in user's public playlists on aurral.org. `available` says the
 * server can publish at all, and `handle` is their linked aurral.org name.
 */
export type PublicPlaylistState = {
  available: boolean;
  handle: string | null;
  playlistIds: string[];
};

export async function getPublicPlaylists(): Promise<PublicPlaylistState> {
  return api.get<PublicPlaylistState>("/hub-link/public-playlists");
}

/** A 422 means aurral.org wants a different name. */
export async function makePlaylistPublic(
  playlistId: string,
): Promise<PublicPlaylistState> {
  return api.put<PublicPlaylistState>(
    `/hub-link/public-playlists/${encodeURIComponent(playlistId)}`,
  );
}

export async function makePlaylistPrivate(
  playlistId: string,
): Promise<PublicPlaylistState> {
  return api.delete<PublicPlaylistState>(
    `/hub-link/public-playlists/${encodeURIComponent(playlistId)}`,
  );
}

/** What the playlist's generated cover uses now. Null for an uploaded one. */
export async function getPlaylistCoverPick(
  playlistId: string,
): Promise<PlaylistCoverPick | null> {
  const { pick } = await api.get<{ pick: PlaylistCoverPick | null }>(
    `${FLOW}/artwork/${encodeURIComponent(playlistId)}/pick`,
  );
  return pick;
}

/** Another generated cover to preview. Nothing is saved. */
export async function shufflePlaylistCover(
  playlistId: string,
  style: PlaylistCoverStyle,
  previous: PlaylistCoverPick | null,
): Promise<PlaylistCoverPick | null> {
  const { pick } = await api.post<{ pick: PlaylistCoverPick | null }>(
    `${FLOW}/artwork/${encodeURIComponent(playlistId)}/shuffle`,
    { style, previous },
  );
  return pick;
}

/**
 * Saves a generated cover. `fallback` says the artist style had no photo, so
 * the server made a simple one.
 */
export async function generatePlaylistCover(
  playlistId: string,
  pick: PlaylistCoverPick,
): Promise<{ fallback: boolean }> {
  const { fallback } = await api.post<{ ok: boolean; fallback?: boolean }>(
    `${FLOW}/artwork/${encodeURIComponent(playlistId)}/generate`,
    { style: pick.style, pick },
  );
  return { fallback: !!fallback };
}

/** The image's bytes as the body. The server takes up to 8 MB. */
export async function uploadPlaylistCover(
  playlistId: string,
  image: ArrayBuffer,
  contentType: string,
): Promise<void> {
  await api.put(`${FLOW}/artwork/${encodeURIComponent(playlistId)}`, image, {
    contentType,
  });
}

export async function removePlaylistCover(playlistId: string): Promise<void> {
  await api.delete(`${FLOW}/artwork/${encodeURIComponent(playlistId)}`);
}

/** A generated cover drawn with `title`, before it's saved. */
export function getPlaylistCoverPreviewSource(
  playlistId: string,
  title: string,
  pick: PlaylistCoverPick,
  token: string | null,
): FlowAuthedSource {
  const base = api.defaults.baseURL;
  const query = [
    ["title", title],
    ["style", pick.style],
    ["artistKey", pick.artistKey ?? ""],
    ["template", pick.template],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return authedSource(
    `${base}${FLOW}/artwork/${encodeURIComponent(playlistId)}/preview?${query}`,
    token,
  );
}

/**
 * Blocked download jobs wait for a decision before Aurral imports them. The
 * jobId comes from an activity entry with status "blocked".
 */
export async function approveBlockedJob(jobId: string) {
  return api.post(`${FLOW}/jobs/${encodeURIComponent(jobId)}/approve`);
}

export async function denyBlockedJob(jobId: string) {
  return api.post(`${FLOW}/jobs/${encodeURIComponent(jobId)}/deny`);
}

/**
 * `status` is "cancel_requested" when the download client's cleanup is still
 * running; the job reaches "cancelled" once it finishes.
 */
export type TrackJobControlResult = {
  jobId: string;
  status: FlowJobStatus;
};

export async function cancelTrackJob(
  jobId: string,
): Promise<TrackJobControlResult> {
  return api.post<TrackJobControlResult>(
    `${FLOW}/jobs/${encodeURIComponent(jobId)}/cancel`,
  );
}

/** An active download is stopped first, then queued again. */
export async function retryTrackJob(
  jobId: string,
): Promise<TrackJobControlResult> {
  return api.post<TrackJobControlResult>(
    `${FLOW}/jobs/${encodeURIComponent(jobId)}/retry`,
  );
}
