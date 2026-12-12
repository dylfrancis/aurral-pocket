import Constants from "expo-constants";
import { IS_IOS } from "@/constants/platform";
import { SecureStorage } from "@/lib/storage";

const DEVICE_PREFIX = "Aurral Pocket";

/**
 * This install's player name, as "Aurral Pocket on iPhone 1a2b", made once and
 * kept on this phone alone. Queue sync and remote playback both go by it.
 */
export async function playerDeviceName(): Promise<string> {
  const stored = await SecureStorage.getPlayerDevice();
  if (stored) return stored;
  const model =
    Constants.deviceName?.trim().slice(0, 60) ||
    (IS_IOS ? "iPhone" : "Android");
  const tag = Math.floor(Math.random() * 0x10000)
    .toString(16)
    .padStart(4, "0");
  const created = `${DEVICE_PREFIX} on ${model} ${tag}`;
  await SecureStorage.setPlayerDevice(created);
  return created;
}

/**
 * Aurral's own players end their name with a random tag that only tells two
 * of them apart, as in "Aurral web 1a2b3c4d".
 */
export function deviceLabel(name: string): string {
  return /^(Aurral .+) [0-9a-f]{4,8}$/.exec(name)?.[1] ?? name;
}
