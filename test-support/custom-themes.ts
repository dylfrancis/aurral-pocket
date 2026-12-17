import type { Theme } from "@/lib/types/theme";

/** Custom themes, as made on the web. */
export const dusk: Theme = {
  id: "custom-dusk",
  name: "Dusk",
  dark: { background: "#1b1d2a", accent: "#c3a6ff" },
};
export const dawn: Theme = { ...dusk, id: "custom-dawn", name: "Dawn" };
