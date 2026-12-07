import { createContext, use, type ComponentProps } from "react";
import { Stack } from "expo-router";
import type { LayoutSearchBar } from "@/constants/navigation";

/** Null when the route's layout declares no bar. Undefined outside a `TabStack`. */
export const LayoutSearchBarContext = createContext<
  LayoutSearchBar | null | undefined
>(undefined);

type Props = Pick<
  ComponentProps<typeof Stack.SearchBar>,
  "ref" | "onChangeText" | "onCancelButtonPress" | "onSearchButtonPress"
>;

/**
 * Gives the search bar the route's layout declared its handlers. The look
 * comes from the layout, so the bar never changes shape as the screen loads.
 */
export function HeaderSearchBar(handlers: Props) {
  const layoutBar = use(LayoutSearchBarContext);
  if (__DEV__ && layoutBar === null) {
    throw new Error(
      "This route's layout declares no search bar, so the page would jump as the bar joins the header. Spread layoutSearchBar(…) into the route's options in every tab that has it.",
    );
  }
  // eslint-disable-next-line no-restricted-syntax
  return <Stack.SearchBar {...layoutBar} {...handlers} />;
}

/** Takes the layout's search bar away on a page with nothing to search. */
export function NoHeaderSearchBar() {
  return <Stack.Screen options={{ headerSearchBarOptions: undefined }} />;
}
