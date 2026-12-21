import type { Permission } from "@/lib/types/auth";

export type HasPermission = (permission: Permission) => boolean;

/**
 * Aurral's playlist status, Activity's playlist controls and Search's
 * playlists answer to either permission, each showing only what it covers.
 */
export function canAccessCollections(hasPermission: HasPermission) {
  return hasPermission("accessPlaylists") || hasPermission("accessFlows");
}
