import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { ApiError } from "@/lib/api/client";
import {
  createPlainShareLink,
  createShareLink,
  getShareAvailability,
  getSharedLinks,
  stopSharedLink,
  type ShareExpiry,
  type ShareRefs,
  type SharedLink,
  type SharedLinks,
} from "@/lib/api/share-links";
import { notifyDone, notifyError } from "@/lib/feedback";
import { shareKeys } from "@/lib/query-keys";
import { hasLiveFiles, stopWording, type ShareTarget } from "@/lib/share-links";

const TUNNEL_POLL_MS = 5000;

/**
 * Aurral keeps links and shares files only for a user account. The server's
 * own API key has none, so it gets details-only links.
 */
export function useHasUserAccount(): boolean {
  const { user } = useAuth();
  return user != null && user.id > 0;
}

/** How many of the item's tracks a link could play, read fresh each time. */
export function useShareAvailability(refs: ShareRefs | null) {
  return useQuery({
    queryKey: shareKeys.availability(refs!),
    queryFn: ({ signal }) => getShareAvailability(refs!, signal),
    enabled: refs !== null,
    staleTime: 0,
  });
}

export function useSharedLinks({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: shareKeys.links(),
    queryFn: ({ signal }) => getSharedLinks(signal),
    enabled,
    // While the tunnel is coming up, so the note goes once links can play.
    // Without cloudflared it stays down until someone installs it.
    refetchInterval: (query) => {
      const data = query.state.data;
      return data &&
        (data.tunnel === "starting" || data.tunnel === "unreachable") &&
        hasLiveFiles(data.links, Date.now())
        ? TUNNEL_POLL_MS
        : false;
    },
  });
}

type CreateInput = {
  target: ShareTarget;
  hasAccount: boolean;
  shareFiles: boolean;
  allowDownload: boolean;
  expiresIn: ShareExpiry;
};

export function useCreateShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      target,
      hasAccount,
      shareFiles,
      allowDownload,
      expiresIn,
    }: CreateInput) =>
      hasAccount
        ? createShareLink({
            refs: target.refs,
            manifest: target.manifest,
            shareFiles,
            allowDownload,
            expiresIn,
          })
        : createPlainShareLink(target.manifest),
    // Aurral keeps file and playlist links, which Shared Links lists.
    onSuccess: (link, { target }) => {
      if (link.shareFiles || target.refs.kind === "playlist") {
        void queryClient.invalidateQueries({ queryKey: shareKeys.links() });
      }
    },
  });
}

export function useStopSharedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (link: SharedLink) => stopSharedLink(link.id),
    onSuccess: (_, link) => {
      queryClient.setQueryData<SharedLinks>(
        shareKeys.links(),
        (current) =>
          current && {
            ...current,
            links: current.links.filter((entry) => entry.id !== link.id),
          },
      );
      notifyDone(stopWording(link).done);
    },
    onError: (error) => {
      // Aurral answers 503 once it has taken the files back but couldn't
      // reach aurral.org, so Stop can be tried again.
      if (error instanceof ApiError && error.status === 503) {
        notifyError("Files stopped, but aurral.org wasn't updated", error);
      } else {
        notifyError("Couldn't stop sharing", error);
      }
      void queryClient.invalidateQueries({ queryKey: shareKeys.links() });
    },
  });
}
