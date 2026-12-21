import type { ReactNode } from "react";
import { EmptyState } from "@/components/library/EmptyState";
import { NoHeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { useHasPermission } from "@/hooks/auth/use-has-permission";

/**
 * Flow screens answer 403 without `accessFlows`, and playlist screens without
 * `accessPlaylists`, and a tab's root or a deep link still lands on them.
 * Callers fetch inside `children`, because a suspense query has no `enabled`
 * option: not rendering it is the only way not to fire it.
 */
export function FlowAccessGate({
  permission,
  message,
  children,
}: {
  permission: "accessFlows" | "accessPlaylists";
  message: string;
  children: ReactNode;
}) {
  const hasPermission = useHasPermission();

  if (!hasPermission(permission)) {
    return (
      <ScreenCenter>
        <NoHeaderSearchBar />
        <EmptyState icon="locked" message={message} />
      </ScreenCenter>
    );
  }

  return children;
}
