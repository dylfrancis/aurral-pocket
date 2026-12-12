import { useConnectDevices } from "@/lib/player/player-connect";
import { useOtherDevice, type OtherDevice } from "@/lib/player/queue-sync";

/**
 * The queue another device left to pick up, unless that device is open now:
 * then it's listed with the account's live players instead, as the web app
 * does.
 */
export function useLivePickUp(): OtherDevice | null {
  const otherDevice = useOtherDevice();
  const { devices } = useConnectDevices();
  if (!otherDevice) return null;
  return devices.some((device) => device.writerId === otherDevice.writerId)
    ? null
    : otherDevice;
}
