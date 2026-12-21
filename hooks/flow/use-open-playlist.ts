import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigation, useRouter } from "expo-router";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useTabRootHref } from "@/hooks/use-tab-bar";
import { flowKeys } from "@/lib/query-keys";
import type { FlowStatusSnapshot } from "@/lib/types/flow";
import { flowStatusQueryOptions } from "./use-flow-status";

const isFlow = (status: FlowStatusSnapshot | undefined, id: string) =>
  !!status?.flows.some((flow) => flow.id === id);

const isStaticPlaylist = (status: FlowStatusSnapshot | undefined, id: string) =>
  !!status?.staticPlaylists.some((playlist) => playlist.id === id);

/**
 * An id never changes kind, so a cached snapshot that knows it answers without
 * a request, and the tap responds at once. An id nobody knows, or a failed
 * lookup, lands on Library > Playlists, as the web's redirect does, or on
 * Flows for an account that can't open playlists.
 *
 * Callers must gate on `canAccessCollections`: the lookup answers 403 without
 * `accessPlaylists` or `accessFlows`.
 */
export function useOpenPlaylist() {
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const tabRootHref = useTabRootHref();
  const canOpenPlaylists = useHasPermission()("accessPlaylists");

  return useCallback(
    async (id: string) => {
      const cached = queryClient.getQueryData<FlowStatusSnapshot>(
        flowKeys.status(),
      );
      const status =
        isFlow(cached, id) || isStaticPlaylist(cached, id)
          ? cached
          : await queryClient
              .fetchQuery({
                ...flowStatusQueryOptions(),
                staleTime: 0,
                retry: false,
              })
              .catch(() => undefined);

      // A slow lookup must not pull back someone who has already moved on.
      if (!navigation.isFocused()) return;

      // navigate, not push: while the lookup runs, a second tap must not stack
      // the screen twice.
      router.navigate(
        isFlow(status, id) || !canOpenPlaylists
          ? tabRootHref("flow")
          : "/(app)/(tabs)/(library)/playlists",
      );
    },
    [router, navigation, queryClient, tabRootHref, canOpenPlaylists],
  );
}
