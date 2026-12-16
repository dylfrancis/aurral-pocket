// useLibraryView without storage, for
// `jest.mock("@/hooks/library/use-library-view", () => require("@/test-support/library-view"))`.
// The real hook keeps every list's view in memory for the whole run, so a
// sort one test picks would carry into the next. Each mount here starts on
// the list's defaults. The storage itself is tested in use-library-view-test.
import { useCallback, useState } from "react";
import type {
  LibraryShow,
  LibraryView,
} from "@/hooks/library/use-library-view";
import type { LibraryStatus } from "@/lib/types/library";

const actual = jest.requireActual<
  typeof import("@/hooks/library/use-library-view")
>("@/hooks/library/use-library-view");

export const { sortsFor, offeredSort, preloadLibraryViews } = actual;
export type { LibraryShow, LibraryView };

export function useRememberedListValue<T>(
  _listKey: string,
  parse: (stored: unknown) => T,
) {
  const [value, setValue] = useState<T>(() => parse(undefined));
  return [value, setValue] as const;
}

export function useLibraryView<Sort extends string>(
  _listKey: string,
  sorts: readonly Sort[],
  _shows?: readonly LibraryShow[],
  openedSort?: Sort,
) {
  const [view, setView] = useState<LibraryView<Sort>>({
    sort: openedSort ?? sorts[0],
    show: "all",
    status: null,
  });
  // Stable, as the real hook's are, so a memoized header keeps its identity.
  const setSort = useCallback(
    (sort: Sort) => setView((current) => ({ ...current, sort })),
    [],
  );
  const setShow = useCallback(
    (show: LibraryShow) => setView((current) => ({ ...current, show })),
    [],
  );
  const setStatus = useCallback(
    (status: LibraryStatus | null) =>
      setView((current) => ({ ...current, status })),
    [],
  );
  return { view, setSort, setShow, setStatus };
}
