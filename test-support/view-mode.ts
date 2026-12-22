// useViewMode without storage, for
// `jest.mock("@/hooks/use-view-mode", () => require("@/test-support/view-mode"))`.
// The real hook keeps the choice in memory for the whole run, so one test's
// grid would carry into the next. The storage is tested in use-view-mode-test.
import { useState } from "react";
import type { ViewMode } from "@/hooks/use-view-mode";

export type { ViewMode };

export function useViewMode(_screenKey: string, defaultMode: ViewMode) {
  return useState<ViewMode>(defaultMode);
}
