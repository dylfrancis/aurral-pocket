import { AppState } from "react-native";

/** Hear the app come back from the background. Returns unsubscribe. */
export function onForeground(listener: () => void): () => void {
  let wasBackground = AppState.currentState === "background";
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "background") wasBackground = true;
    else if (state === "active" && wasBackground) {
      wasBackground = false;
      listener();
    }
  });
  return () => subscription.remove();
}
