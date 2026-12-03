import { Alert } from "react-native";
import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import * as Burnt from "burnt";
import { File } from "expo-file-system";
import { ApiError } from "@/lib/api/client";
import {
  addSharedPlaylistTracks,
  convertFlowToStaticPlaylist,
  createFlow,
  createFlowFromTemplate,
  createSharedPlaylist,
  deleteFlow,
  deleteSharedPlaylist,
  deleteSharedPlaylistTrack,
  downloadSavedFlowTracks,
  generatePlaylistCover,
  removePlaylistCover,
  removeSharedPlaylistTracks,
  reorderSharedPlaylistTracks,
  setFlowEnabled,
  startFlow,
  updateFlow,
  updateSharedPlaylist,
  uploadPlaylistCover,
} from "@/lib/api/flow";
import { activityKeys, flowKeys } from "@/lib/query-keys";
import { waitForStaticPlaylist } from "./use-flow-status";
import type {
  Flow,
  FlowFormValues,
  FlowJob,
  FlowStatusSnapshot,
  PlaylistCoverDraft,
  SharedPlaylistTrack,
} from "@/lib/types/flow";

/**
 * An ApiError's message is the server's `message` field, or its `error` field
 * when the body has no `message`.
 */
function toastError(title: string, err: Error) {
  Burnt.toast({ title, message: err.message, preset: "error" });
}

const NAME_CONFLICT = /^(?:Flow name|Playlist) "(.+)" already exists$/;

/**
 * Flows and static playlists share one namespace, but the server words a
 * conflict by the kind being saved: `Flow name "Chill" already exists` can mean
 * a static playlist, which the Flows tab doesn't list. Saves to a static
 * playlist never reach this: they are queued, so the server has already
 * answered by the time it checks the name.
 */
function rethrowClearNameConflict(err: unknown): never {
  if (err instanceof ApiError) {
    const name = NAME_CONFLICT.exec(err.message)?.[1];
    if (name) {
      throw new ApiError(
        err.status,
        `"${name}" is already used by a flow or a playlist.`,
        err.body,
      );
    }
  }
  throw err;
}

function useFlowInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: flowKeys.status() }),
      queryClient.invalidateQueries({ queryKey: flowKeys.jobsAll() }),
    ]);
}

export function useCreateFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (payload: FlowFormValues) =>
      createFlow(payload).catch(rethrowClearNameConflict),
    onSuccess: invalidate,
  });
}

/**
 * Adds the new flow to the cached snapshot, so its page can open before the
 * next status arrives.
 */
export function useCreateFlowFromTemplate() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (templateId: string) =>
      createFlowFromTemplate(templateId).catch(rethrowClearNameConflict),
    onSuccess: async (flow) => {
      // A status fetch already in flight would put back a snapshot without
      // the flow.
      await queryClient.cancelQueries({ queryKey: flowKeys.status() });
      queryClient.setQueryData<FlowStatusSnapshot>(flowKeys.status(), (prev) =>
        prev && !prev.flows.some((entry) => entry.id === flow.id)
          ? { ...prev, flows: [...prev.flows, flow] }
          : prev,
      );
      void invalidate();
    },
  });
}

export function useUpdateFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({
      flowId,
      payload,
    }: {
      flowId: string;
      payload: Partial<FlowFormValues>;
    }) => updateFlow(flowId, payload).catch(rethrowClearNameConflict),
    onSuccess: invalidate,
  });
}

export function useDeleteFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (flowId: string) => deleteFlow(flowId),
    onSettled: invalidate,
    onError: (err) => toastError("Couldn't delete flow", err),
  });
}

async function patchCachedFlow(
  queryClient: QueryClient,
  flowId: string,
  patch: Partial<Flow>,
) {
  await queryClient.cancelQueries({ queryKey: flowKeys.status() });
  const prev = queryClient.getQueryData<FlowStatusSnapshot>(flowKeys.status());
  if (prev) {
    queryClient.setQueryData<FlowStatusSnapshot>(flowKeys.status(), {
      ...prev,
      flows: prev.flows.map((f) => (f.id === flowId ? { ...f, ...patch } : f)),
    });
  }
  return { prev };
}

export function useSetFlowEnabled() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ flowId, enabled }: { flowId: string; enabled: boolean }) =>
      setFlowEnabled(flowId, enabled),
    onMutate: ({ flowId, enabled }) =>
      patchCachedFlow(queryClient, flowId, { enabled }),
    onError: (err, { enabled }, context) => {
      if (context?.prev) {
        queryClient.setQueryData(flowKeys.status(), context.prev);
      }
      toastError(
        enabled ? "Couldn't turn on flow" : "Couldn't turn off flow",
        err,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: flowKeys.status() });
      queryClient.invalidateQueries({ queryKey: flowKeys.jobsAll() });
    },
  });
}

export function useSetFlowAutoDownload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      flowId,
      autoDownload,
    }: {
      flowId: string;
      autoDownload: boolean;
    }) => updateFlow(flowId, { autoDownload }),
    onMutate: ({ flowId, autoDownload }) =>
      patchCachedFlow(queryClient, flowId, { autoDownload }),
    onError: (err, _variables, context) => {
      if (context?.prev) {
        queryClient.setQueryData(flowKeys.status(), context.prev);
      }
      toastError("Couldn't change automatic downloads", err);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: flowKeys.status() }),
  });
}

function setCachedJobStatuses(
  queryClient: QueryClient,
  flowId: string,
  jobIds: ReadonlySet<string>,
  status: FlowJob["status"],
) {
  queryClient.setQueryData<FlowJob[]>(flowKeys.jobs(flowId), (jobs) =>
    jobs?.map((job) => (jobIds.has(job.id) ? { ...job, status } : job)),
  );
}

/**
 * The server answers before the jobs move, so refetching them on success would
 * bring back the saved rows for a moment.
 */
export function useDownloadSavedFlowTracks() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (flowId: string) => downloadSavedFlowTracks(flowId),
    onMutate: async (flowId) => {
      await queryClient.cancelQueries({ queryKey: flowKeys.jobs(flowId) });
      const savedIds = new Set(
        queryClient
          .getQueryData<FlowJob[]>(flowKeys.jobs(flowId))
          ?.filter((job) => job.status === "saved")
          .map((job) => job.id),
      );
      setCachedJobStatuses(queryClient, flowId, savedIds, "pending");
      return { savedIds };
    },
    onSuccess: (_data, _flowId, { savedIds }) => {
      Burnt.toast({
        title: `Downloading ${savedIds.size} track${savedIds.size === 1 ? "" : "s"}`,
        preset: "done",
      });
      void queryClient.invalidateQueries({ queryKey: flowKeys.status() });
      void queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
    },
    onError: (err, flowId, context) => {
      if (context) {
        setCachedJobStatuses(queryClient, flowId, context.savedIds, "saved");
      }
      void invalidate();
      // The message lists the sources to set up. It's too long for a toast,
      // and Android's toast shows only the title.
      if (err instanceof ApiError && err.status === 409) {
        Alert.alert("Couldn't Download", err.message);
        return;
      }
      toastError("Couldn't download tracks", err);
    },
  });
}

export function useStartFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({ flowId, limit }: { flowId: string; limit?: number }) =>
      startFlow(flowId, limit),
    onSuccess: invalidate,
    onError: (err) => toastError("Couldn't start flow", err),
  });
}

export function useConvertFlowToStaticPlaylist() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({ flowId, name }: { flowId: string; name?: string }) =>
      convertFlowToStaticPlaylist(flowId, name).catch(rethrowClearNameConflict),
    onSuccess: (playlist) => {
      // Android's toast shows only the title, so the place goes there.
      Burnt.toast({
        title: "Saved to Playlists in Library",
        message: playlist.name,
        preset: "done",
      });
      return invalidate();
    },
    onError: (err) => toastError("Couldn't save playlist", err),
  });
}

/**
 * With `untilListed`, it settles only once the status lists the new playlist,
 * so its page can open straight away.
 */
export function useCreateSharedPlaylist() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: async ({
      untilListed,
      ...payload
    }: {
      name: string;
      tracks?: SharedPlaylistTrack[];
      untilListed?: boolean;
    }) => {
      const created = await createSharedPlaylist(payload);
      if (
        untilListed &&
        !(await waitForStaticPlaylist(queryClient, created.playlistId))
      ) {
        // The server drops a taken name without saying so.
        throw new Error(
          `Aurral hasn't listed "${payload.name}" yet. Another playlist may already use that name.`,
        );
      }
      return created;
    },
    onSuccess: invalidate,
  });
}

export function useAddSharedPlaylistTracks() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({
      playlistId,
      tracks,
    }: {
      playlistId: string;
      tracks: SharedPlaylistTrack[];
    }) => addSharedPlaylistTracks(playlistId, tracks),
    onSuccess: invalidate,
  });
}

export type PlaylistEdits = {
  playlistId: string;
  /** Unset when the name stays. */
  name?: string;
  /** The kept songs' job ids in their new order. Unset when it stays. */
  order?: string[];
  removed: string[];
  cover?: PlaylistCoverDraft;
  /** The new Auto-sync interval in hours, 0 for none. Unset when it stays. */
  syncHours?: number;
};

/** Says whether an artist cover had no photo, so the server made a simple one. */
async function saveCover(
  playlistId: string,
  cover: PlaylistCoverDraft,
): Promise<{ fallback: boolean }> {
  switch (cover.kind) {
    case "generated":
      return generatePlaylistCover(playlistId, cover.pick);
    case "upload": {
      const image = await new File(cover.uri).arrayBuffer();
      await uploadPlaylistCover(playlistId, image, cover.mimeType);
      return { fallback: false };
    }
    case "removed":
      await removePlaylistCover(playlistId);
      return { fallback: false };
  }
}

/**
 * Saves Edit Playlist through the routes collaborators can use too, since a
 * whole track list is refused once a playlist is shared. The order goes first:
 * it leaves the removed songs in their places until they go.
 */
export function useSavePlaylistEdits() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: async ({
      playlistId,
      name,
      order,
      removed,
      cover,
      syncHours,
    }: PlaylistEdits) => {
      // Auto-sync goes with the name, ahead of the order: a sync between the
      // two would put the source's order back.
      const importSource =
        syncHours === undefined
          ? undefined
          : { syncEnabled: syncHours > 0, syncIntervalHours: syncHours };
      if (name !== undefined || importSource) {
        await updateSharedPlaylist(playlistId, { name, importSource });
      }
      if (order) await reorderSharedPlaylistTracks(playlistId, order);
      if (removed.length > 0) {
        await removeSharedPlaylistTracks(playlistId, removed);
      }
      if (!cover) return { fallback: false };
      // A generated cover draws the name the server has, and a rename waits
      // in its queue. A rename it drops still gets a cover, with the old name.
      if (name !== undefined && cover.kind === "generated") {
        await waitForStaticPlaylist(
          queryClient,
          playlistId,
          (playlist) => playlist.name === name,
        );
      }
      return saveCover(playlistId, cover);
    },
    // A failure partway still leaves the earlier edits saved.
    onSettled: invalidate,
  });
}

export function useDeleteSharedPlaylist() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (playlistId: string) => deleteSharedPlaylist(playlistId),
    onSettled: invalidate,
    onError: (err) => toastError("Couldn't delete playlist", err),
  });
}

export function useDeleteSharedPlaylistTrack() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({
      playlistId,
      jobId,
    }: {
      playlistId: string;
      jobId: string;
    }) => deleteSharedPlaylistTrack(playlistId, jobId),
    onSuccess: invalidate,
    onError: (err) => toastError("Couldn't remove track", err),
  });
}
