import type { SleepChoices } from "@/components/player/sleep-timer-types";
import type { IconKey } from "@/constants/icons";
import type { PluginMenuItem } from "@/hooks/plugins/use-plugin-actions";

export type TrackMenuActionId =
  | "library"
  | "playlist"
  | "album"
  | "artist"
  | "source"
  | "download"
  | "retry"
  | "stop"
  | "remove"
  | "save-offline"
  | "remove-offline"
  | "saved-with"
  | "info"
  | "share"
  | "delete";

const ICON_OF: Record<TrackMenuActionId, IconKey> = {
  library: "addToLibrary",
  playlist: "addToPlaylist",
  album: "album",
  artist: "artist",
  source: "playlist",
  download: "download",
  retry: "refresh",
  stop: "stopDownload",
  remove: "removeFromList",
  "save-offline": "saveOffline",
  "remove-offline": "removeOffline",
  "saved-with": "savedOffline",
  info: "info",
  share: "share",
  delete: "delete",
};

export type TrackMenuAction = {
  id: TrackMenuActionId;
  title: string;
  destructive?: boolean;
  /** Shown, but can't be picked. */
  disabled?: boolean;
  /** In place of the id's own, where one id opens several kinds of page. */
  icon?: IconKey;
};

export function trackMenuIcon({ id, icon }: TrackMenuAction): IconKey {
  return icon ?? ICON_OF[id];
}

export type TrackMenuProps = {
  /** Each platform file gives them their icons. */
  actions: TrackMenuAction[];
  onAction: (id: TrackMenuActionId) => void;
  /** Set off from the actions by a divider. */
  pluginActions?: PluginMenuItem[];
  /** Below the plugin actions, as Delete is in every ⋯ menu. */
  trailingActions?: TrackMenuAction[];
  /** The Sleep Timer submenu, set off below everything about the track. */
  sleepChoices?: SleepChoices;
  triggerColor: string;
};
