import { useEffect } from "react";
import { watchPreviews } from "@/lib/player/preview-watch";

/**
 * Watches every clip the player takes up, including one queued from a list
 * such as Top Tracks, so one that can't load moves on. Mounted once, for the
 * app.
 */
export function usePreviewWatch() {
  useEffect(() => watchPreviews(), []);
}
