import { useCallback } from "react";
import { useAuth } from "@/contexts/auth-context";
import type { Permission } from "@/lib/types/auth";

export function useHasPermission() {
  const { user } = useAuth();

  return useCallback(
    (perm: Permission): boolean => {
      if (!user) return false;
      if (user.role === "admin") return true;
      return !!user.permissions?.[perm];
    },
    [user],
  );
}
