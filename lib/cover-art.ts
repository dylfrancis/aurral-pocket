import { absolutizeImageUrl } from "@/lib/api/client";
import type { CoverArtResponse } from "@/lib/types/library";

/** The front image of a cover lookup, else its first, as an absolute URL. */
export function coverArtUrlFrom(cover: CoverArtResponse | undefined) {
  const images = cover?.images;
  const raw =
    images?.find((img) => img.front)?.image ?? images?.[0]?.image ?? null;
  return absolutizeImageUrl(raw);
}
