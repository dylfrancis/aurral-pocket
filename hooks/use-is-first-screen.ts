import { useRoute } from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";

/**
 * Whether this screen is the first in its stack, not pushed above another as
 * Discover is under Library.
 */
export function useIsFirstScreen() {
  const { key } = useRoute();
  return useNavigationState((state) => state?.routes[0]?.key === key);
}
