import type { ComponentProps, ReactNode } from "react";
import { Stack } from "expo-router";
import { LayoutSearchBarContext } from "./HeaderSearchBar";
import { PageColors } from "./PageColors";
import {
  stackScreenOptions,
  type LayoutSearchBar,
} from "@/constants/navigation";
import { useHeaderColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

const screenLayout: ComponentProps<typeof Stack>["screenLayout"] = ({
  options,
  children,
}) => {
  const { searchBar } = options as { searchBar?: LayoutSearchBar };
  return (
    <LayoutSearchBarContext value={searchBar ?? null}>
      <PageColors>{children}</PageColors>
    </LayoutSearchBarContext>
  );
};

/** A tab's stack. Its screens' `HeaderSearchBar` reads what the layout declares. */
export function TabStack({ children }: { children: ReactNode }) {
  const colors = useHeaderColors();
  const sidePadding = useSidePadding();

  return (
    <Stack
      screenOptions={stackScreenOptions(colors, sidePadding)}
      screenLayout={screenLayout}
    >
      {children}
    </Stack>
  );
}
