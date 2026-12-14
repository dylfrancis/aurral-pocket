import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAlbumHref } from "@/hooks/search/use-library-album-lookup";
import { resolveStreamingLink } from "@/lib/api/search";
import type { IncomingLink } from "@/lib/link-inbox";
import { searchKeys } from "@/lib/query-keys";
import {
  linkOutcome,
  type LinkDestination,
} from "@/lib/streaming-link-outcome";
import { expandShortLink, LinkLookupError } from "@/lib/streaming-links";

/**
 * What a link handed to Pocket opens: follows a short link, asks Aurral what
 * it names, and for an album asks whether the Library has it. Off for a share
 * that held no link.
 */
export function useLinkOutcome(link: IncomingLink | null) {
  const queryClient = useQueryClient();
  const url = link?.url ?? null;

  return useQuery({
    queryKey: searchKeys.openLink(link?.id ?? 0),
    queryFn: async ({ signal }): Promise<LinkDestination> => {
      const fullUrl = await expandShortLink(url!, signal);
      // The song's sheet asks for the same link, and finds it here.
      const resolved = await queryClient
        .fetchQuery({
          queryKey: searchKeys.link(fullUrl),
          queryFn: () => resolveStreamingLink(fullUrl),
          staleTime: Infinity,
        })
        .catch((error: unknown) => {
          throw new LinkLookupError(fullUrl, error);
        });
      const outcome = linkOutcome(resolved, fullUrl);
      return outcome.type === "album"
        ? {
            type: "page",
            href: await fetchAlbumHref(queryClient, outcome.release),
          }
        : outcome;
    },
    enabled: !!url,
    // Aurral's refusals don't change on a retry, and a slow service already
    // took its time.
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}
