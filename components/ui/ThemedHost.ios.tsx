import { Host } from "@expo/ui";
import { useColorScheme } from "@/hooks/use-color-scheme";
import type { ThemedHostProps } from "./themed-host";

/** Holds SwiftUI content. Each control takes the theme's colors itself. */
export function ThemedHost(props: ThemedHostProps) {
  return <Host colorScheme={useColorScheme()} {...props} />;
}
