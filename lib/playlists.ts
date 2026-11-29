import type { User } from "@/lib/types/auth";
import type { SharedPlaylist } from "@/lib/types/flow";

/**
 * The server's rule: admins and the owner manage a playlist, which covers its
 * name, cover, collaborators and settings. Collaborators change only its songs.
 */
export function canManagePlaylist(
  user: Pick<User, "id" | "role"> | null | undefined,
  playlist: Pick<SharedPlaylist, "ownerUserId">,
): boolean {
  if (!user) return false;
  return user.role === "admin" || playlist.ownerUserId === user.id;
}
