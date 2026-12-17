import { useColorScheme as useRNColorScheme } from "react-native";
import type { ThemeMode } from "@/lib/types/theme";

export function useColorScheme(): ThemeMode {
  const scheme = useRNColorScheme();
  return scheme === "dark" ? "dark" : "light";
}
