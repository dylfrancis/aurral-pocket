import { Alert } from "react-native";
import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { File } from "expo-file-system";
import { invalidateDownloadState } from "@/hooks/activity/download-state";
import { rereadLibraryAfterQueuedDelete } from "@/hooks/library/library-lists";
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
import { notifyDone, notifyError } from "@/lib/feedback";
import { flowPayload, takenNames, uniqueName } from "@/lib/flow-format";
import { flowKeys } from "@/lib/query-keys";
import { waitForStaticPlaylist } from "./use-flow-status";
import type {
  Flow,
  FlowFormValues,
  FlowJob,
  FlowStatusSnapshot,
  FlowTemplate,
  PlaylistCoverDraft,
  SharedPlaylistTrack,
} from "@/lib/types/flow";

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

/**
 * Aurral makes a flow off and takes Show in Library only as a change, so both
 * follow the create. A failure in either is said on its own; the flow opens.
 */
export function useCreateFlow() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: async ({
      values,
      enabled,
    }: {
      values: FlowFormValues;
      enabled: boolean;
    }) => {
      const flow = await createFlow(flowPayload(values)).catch(
        rethrowClearNameConflict,
      );
      let showInLibrary = false;
      if (values.showInLibrary) {
        try {
          await updateFlow(flow.id, { showInLibrary: true });
          showInLibrary = true;
        } catch (err) {
          notifyError(
            `Made ${flow.name}, but couldn't show it in Playlists`,
            err,
          );
        }
      }
      let turnedOn = false;
      if (enabled) {
        try {
          await setFlowEnabled(flow.id, true);
          turnedOn = true;
        } catch (err) {
          notifyError(`Made ${flow.name}, but couldn't turn it on`, err);
        }
      }
      return { ...flow, enabled: turnedOn, showInLibrary };
    },
    onSuccess: (flow) => addCachedFlow(queryClient, flow),
    onSettled: invalidate,
  });
}

/**
 * Lists a new flow in the cached snapshot, so its page can open before the
 * next status arrives.
 */
async function addCachedFlow(queryClient: QueryClient, flow: Flow) {
  // A status fetch already in flight would put back a snapshot without it.
  await queryClient.cancelQueries({ queryKey: flowKeys.status() });
  queryClient.setQueryData<FlowStatusSnapshot>(flowKeys.status(), (prev) =>
    prev && !prev.flows.some((entry) => entry.id === flow.id)
      ? { ...prev, flows: [...prev.flows, flow] }
      : prev,
  );
}

/**
 * Names the flow past any it would collide with and turns it on, as the web
 * does.
 */
export function useCreateFlowFromTemplate() {
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: async (template: Pick<FlowTemplate, "id" | "name">) => {
      const flow = await createFlowFromTemplate(
        template.id,
        uniqueName(
          takenNames(
            queryClient.getQueryData<FlowStatusSnapshot>(flowKeys.status()),
          ),
          template.name,
        ),
      ).catch(rethrowClearNameConflict);
      try {
        await setFlowEnabled(flow.id, true);
        return { ...flow, enabled: true };
      } catch (err) {
        notifyError(`Made ${flow.name}, but couldn't turn it on`, err);
        return flow;
      }
    },
    onSuccess: async (flow) => {
      await addCachedFlow(queryClient, flow);
      void invalidate();
    },
  });
}

/**
 * Saves Edit Flow, then its cover. Says whether an artist cover had no photo,
 * so the server made a simple one.
 */
export function useUpdateFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: async ({
      flowId,
      values,
      cover,
    }: {
      flowId: string;
      values: FlowFormValues;
      cover?: PlaylistCoverDraft;
    }) => {
      const flow = await updateFlow(flowId, {
        ...flowPayload(values),
        showInLibrary: values.showInLibrary,
      }).catch(rethrowClearNameConflict);
      if (!cover) return { flow, fallback: false };
      // The rest is saved by now, so a failed cover is said on its own.
      try {
        const { fallback } = await saveCover(flowId, cover);
        return { flow, fallback };
      } catch (err) {
        notifyError(`Saved ${flow.name}, but not its cover`, err);
        return { flow, fallback: false };
      }
    },
    onSettled: invalidate,
  });
}

export function useDeleteFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: (flowId: string) => deleteFlow(flowId),
    onSettled: invalidate,
    onError: (err) => notifyError("Couldn't delete flow", err),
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
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({ flowId, enabled }: { flowId: string; enabled: boolean }) =>
      setFlowEnabled(flowId, enabled),
    onMutate: ({ flowId, enabled }) =>
      patchCachedFlow(queryClient, flowId, { enabled }),
    onError: (err, { enabled }, context) => {
      if (context?.prev) {
        queryClient.setQueryData(flowKeys.status(), context.prev);
      }
      notifyError(
        enabled ? "Couldn't turn on flow" : "Couldn't turn off flow",
        err,
      );
    },
    onSettled: () => void invalidate(),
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
      notifyDone(
        `Downloading ${savedIds.size} track${savedIds.size === 1 ? "" : "s"}`,
      );
      invalidateDownloadState(queryClient, { flow: true, jobs: false });
    },
    onError: (err, flowId, context) => {
      if (context) {
        setCachedJobStatuses(queryClient, flowId, context.savedIds, "saved");
      }
      void invalidate();
      // The message lists the sources to set up. It's too long for a toast,
      // and Android's toast shows only the title.
      if (err instanceof ApiError && err.status === 409) {
        Alert.alert("Couldn't Download Tracks", err.message);
        return;
      }
      notifyError("Couldn't download tracks", err);
    },
  });
}

export function useStartFlow() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({ flowId, limit }: { flowId: string; limit?: number }) =>
      startFlow(flowId, limit),
    onSuccess: invalidate,
    onError: (err) => notifyError("Couldn't start flow", err),
  });
}

export function useConvertFlowToStaticPlaylist() {
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({ flowId, name }: { flowId: string; name?: string }) =>
      convertFlowToStaticPlaylist(flowId, name).catch(rethrowClearNameConflict),
    onSuccess: (playlist) => {
      // Android's toast shows only the title, so the place goes there.
      notifyDone("Saved to Playlists in Library", playlist.name);
      return invalidate();
    },
    onError: (err) => notifyError("Couldn't save playlist", err),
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
  const queryClient = useQueryClient();
  const invalidate = useFlowInvalidate();
  return useMutation({
    mutationFn: ({
      playlistId,
      deleteTracks,
    }: {
      playlistId: string;
      /** Also the songs downloaded for it. */
      deleteTracks: boolean;
    }) => deleteSharedPlaylist(playlistId, { deleteTracks }),
    onSuccess: (_data, { deleteTracks }) => {
      if (deleteTracks) rereadLibraryAfterQueuedDelete(queryClient);
    },
    onSettled: invalidate,
    onError: (err) => notifyError("Couldn't delete playlist", err),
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
    onError: (err) => notifyError("Couldn't remove track", err),
  });
}
