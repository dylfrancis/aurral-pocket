// eslint-disable-next-line no-restricted-imports
import { useHeaderHeight } from "expo-router/react-navigation";

/**
 * The header's height, for scroll offsets only. It's a guess until iOS reports
 * the real one, up to a second after the page shows, so a page padded by it
 * jumps. Place content with `contentInsetAdjustmentBehavior="automatic"`.
 */
export const useScrollHeaderHeight = useHeaderHeight;
