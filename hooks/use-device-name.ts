import { Platform, useWindowDimensions } from "react-native";

export type DeviceName = "iPhone" | "iPad" | "phone" | "tablet";

/** Android's own line between a phone and a tablet, in dp. */
const TABLET_MIN_WIDTH = 600;

/** What people call the device Pocket runs on, as it reads mid-sentence. */
export function useDeviceName(): DeviceName {
  const { width, height } = useWindowDimensions();
  if (Platform.OS === "ios") return Platform.isPad ? "iPad" : "iPhone";
  return Math.min(width, height) >= TABLET_MIN_WIDTH ? "tablet" : "phone";
}
