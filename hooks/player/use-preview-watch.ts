import { useEffect } from "react";
import { watchPreviews } from "@/lib/player/preview-watch";

/**
 * Watches every preview the player takes up, so one that can't load moves on.
 * Mounted once, for the app.
 */
export function usePreviewWatch() {
  useEffect(() => watchPreviews(), []);
}
