import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Burnt from "burnt";
import {
  addPlaylistMember,
  getPlaylistPeople,
  getPublicPlaylists,
  makePlaylistPrivate,
  makePlaylistPublic,
  removePlaylistMember,
  setPlaylistRecordHistory,
  setPlaylistTrackAvailability,
  updateSharedPlaylist,
  type PublicPlaylistState,
} from "@/lib/api/flow";
import { flowKeys } from "@/lib/query-keys";
import type {
  FlowStatusSnapshot,
  PlaylistImportSource,
  PlaylistMember,
  SharedPlaylist,
} from "@/lib/types/flow";

function toastError(title: string, err: Error) {
  Burnt.toast({ title, message: err.message, preset: "error" });
}

/** Writes a change into the cached status, so menus show it at once. */
function usePatchPlaylist() {
  const queryClient = useQueryClient();
  return (playlistId: string, patch: (p: SharedPlaylist) => SharedPlaylist) =>
    queryClient.setQueryData<FlowStatusSnapshot>(flowKeys.status(), (status) =>
      status
        ? {
            ...status,
            staticPlaylists: status.staticPlaylists.map((playlist) =>
              playlist.id === playlistId ? patch(playlist) : playlist,
            ),
          }
        : status,
    );
}

export type PlaylistOption = "recordHistory" | "showTrackAvailability";

/** Scrobble Songs and Show Track Availability. Both answer at once. */
export function useSetPlaylistOption() {
  const patch = usePatchPlaylist();
  return useMutation({
    mutationFn: ({
      playlistId,
      option,
      enabled,
    }: {
      playlistId: string;
      option: PlaylistOption;
      enabled: boolean;
    }) =>
      option === "recordHistory"
        ? setPlaylistRecordHistory(playlistId, enabled)
        : setPlaylistTrackAvailability(playlistId, enabled),
    onSuccess: (_data, { playlistId, option, enabled }) =>
      patch(playlistId, (playlist) => ({ ...playlist, [option]: enabled })),
    onError: (err) => toastError("Couldn't change the playlist", err),
  });
}

type SyncChange = Partial<
  Pick<
    PlaylistImportSource,
    "syncEnabled" | "syncIntervalHours" | "keepRemovedTracks"
  >
>;

/**
 * Auto-sync and Keep Removed, for an import. The server queues the change, so
 * the cache takes it now and the next status confirms it.
 */
export function useSetPlaylistSync() {
  const queryClient = useQueryClient();
  const patch = usePatchPlaylist();
  return useMutation({
    mutationFn: ({
      playlistId,
      change,
    }: {
      playlistId: string;
      change: SyncChange;
    }) => updateSharedPlaylist(playlistId, { importSource: change }),
    onSuccess: (_data, { playlistId, change }) =>
      patch(playlistId, (playlist) =>
        playlist.importSource
          ? {
              ...playlist,
              importSource: { ...playlist.importSource, ...change },
            }
          : playlist,
      ),
    onError: (err) => toastError("Couldn't change syncing", err),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: flowKeys.status() }),
  });
}

/** Only the owner can publish, so only they read it. */
export function usePublicPlaylists(enabled: boolean) {
  return useQuery({
    queryKey: flowKeys.publicPlaylists(),
    queryFn: getPublicPlaylists,
    enabled,
  });
}

/** Rejects with the server's error, so a 422 can ask for a new name. */
export function useSetPlaylistPublic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      playlistId,
      isPublic,
    }: {
      playlistId: string;
      isPublic: boolean;
    }) =>
      isPublic
        ? makePlaylistPublic(playlistId)
        : makePlaylistPrivate(playlistId),
    onSuccess: (state: PublicPlaylistState) =>
      queryClient.setQueryData(flowKeys.publicPlaylists(), state),
  });
}

/** People on this server the owner could add. */
export function usePlaylistPeople(playlistId: string) {
  return useQuery({
    queryKey: flowKeys.people(playlistId),
    queryFn: () => getPlaylistPeople(playlistId),
    staleTime: 0,
  });
}

/**
 * Adds someone by username, or removes them by id. A collaborator removing
 * themselves leaves the playlist.
 */
export function useEditPlaylistMembers() {
  const queryClient = useQueryClient();
  const patch = usePatchPlaylist();
  return useMutation({
    mutationFn: (
      edit:
        | { playlistId: string; add: string }
        | { playlistId: string; remove: number },
    ): Promise<PlaylistMember[]> =>
      "add" in edit
        ? addPlaylistMember(edit.playlistId, edit.add)
        : removePlaylistMember(edit.playlistId, edit.remove),
    onSuccess: (members, { playlistId }) =>
      patch(playlistId, (playlist) => ({
        ...playlist,
        members: members.length > 0 ? members : undefined,
      })),
    onSettled: (_data, _err, { playlistId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: flowKeys.status() }),
        queryClient.invalidateQueries({
          queryKey: flowKeys.people(playlistId),
        }),
      ]),
  });
}
