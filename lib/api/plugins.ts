import { api } from "./client";
import type {
  AlbumGroups,
  PluginAction,
  PluginActionInput,
  PluginActions,
} from "@/lib/types/plugins";

/**
 * Aurral gives a plugin 2 minutes to answer an action. Waiting longer lets
 * Aurral's own answer, or its timeout error, arrive first.
 */
const ACTION_TIMEOUT_MS = 150_000;

/**
 * Aurral leaves out admin-only actions for anyone else, and lists none in safe
 * mode.
 */
export async function getPluginActions(): Promise<PluginActions> {
  const { actions, albumGroups } =
    await api.get<Partial<PluginActions>>("/plugins/actions");
  return { actions: actions ?? [], albumGroups: albumGroups === true };
}

/**
 * How a plugin groups a Library album's tracks. Aurral asks the first enabled
 * plugin that groups albums, and answers 502 when it fails.
 */
export function getAlbumGroups(
  albumId: string,
  signal?: AbortSignal,
): Promise<AlbumGroups> {
  return api.get<AlbumGroups>(
    `/plugins/album-groups/${encodeURIComponent(albumId)}`,
    { signal },
  );
}

/**
 * Returns what to tell the user. A background action answers at once with
 * "… started", and its result comes later on the `plugins` channel.
 */
export async function runPluginAction(
  action: PluginAction,
  input: PluginActionInput,
): Promise<string> {
  const { message } = await api.post<{ message: string }>(
    `/plugins/${encodeURIComponent(action.pluginId)}/actions/${encodeURIComponent(action.id)}`,
    input,
    { timeout: ACTION_TIMEOUT_MS },
  );
  return message;
}
