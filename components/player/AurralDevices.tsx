import { Alert, View } from "react-native";
import {
  ConnectCard,
  ConnectDeviceList,
  ConnectSheetLayout,
  VolumeSlider,
} from "@/components/player/ConnectSheetLayout";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { SheetAction } from "@/components/ui/SheetAction";
import type { IconKey } from "@/constants/icons";
import { useCurrentTrack, type ControlledDevice } from "@/lib/player/player";
import {
  controlDevice,
  moveToDevice,
  playHere,
  setDeviceVolume,
  stopControlling,
  useConnectDevices,
} from "@/lib/player/player-connect";
import type {
  ConnectDeviceKind,
  ConnectDeviceSummary,
} from "@/lib/types/player-connect";

/*
 * The account's other open Aurral players in the Connect sheet: the web app,
 * the desktop app and other phones. See lib/player/player-connect.
 */

const DEVICE_ICONS: Record<ConnectDeviceKind, IconKey> = {
  desktop: "computer",
  mobile: "phone",
  web: "webPlayer",
};

export function deviceIcon(kind: ConnectDeviceKind): IconKey {
  return DEVICE_ICONS[kind];
}

/** As in "Playing · Roads · AirPods", or what a tap would do. */
function deviceDetail(device: ConnectDeviceSummary, hasMusic: boolean) {
  if (!device.hasQueue) return hasMusic ? "Move playback here" : "Not playing";
  return [
    device.isPlaying ? "Playing" : "Paused",
    device.trackTitle,
    device.outputLabel,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * An idle device takes the music; one that plays is controlled as it is,
 * unless the listener would rather move theirs there.
 */
function pickDevice(device: ConnectDeviceSummary, hasMusic: boolean): void {
  if (!device.hasQueue) {
    void (hasMusic ? moveToDevice : controlDevice)(device.clientId);
    return;
  }
  if (!hasMusic) {
    void controlDevice(device.clientId);
    return;
  }
  const playing = device.trackTitle
    ? `It's playing “${device.trackTitle}”. `
    : "";
  Alert.alert(
    `Control “${device.name}”?`,
    `${playing}Move Playback There plays this music there instead.`,
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Move Playback There",
        onPress: () => void moveToDevice(device.clientId),
      },
      {
        text: `Control ${device.name}`,
        onPress: () => void controlDevice(device.clientId),
      },
    ],
  );
}

type DeviceRowsProps = {
  devices: ConnectDeviceSummary[];
  busyId: string | null;
  /** Music the device would take in place of its own. */
  hasMusic: boolean;
};

function DeviceRows({ devices, busyId, hasMusic }: DeviceRowsProps) {
  return devices.map((device) => (
    <SheetAction
      key={device.clientId}
      icon={deviceIcon(device.kind)}
      label={device.name}
      detail={deviceDetail(device, hasMusic)}
      pending={device.clientId === busyId}
      disabled={busyId !== null}
      onPress={() => pickDevice(device, hasMusic)}
    />
  ));
}

/** The account's other players, listed while the phone plays itself. */
export function AurralDeviceSection({ hasMusic }: { hasMusic: boolean }) {
  const { devices, busyId } = useConnectDevices();
  if (devices.length === 0) return null;
  return (
    <View>
      <SectionLabel>Aurral Devices</SectionLabel>
      <DeviceRows devices={devices} busyId={busyId} hasMusic={hasMusic} />
    </View>
  );
}

/** The Connect sheet while the phone controls another player. */
export function ControllingSheet({
  device,
  thisPhone,
}: {
  device: ControlledDevice;
  /** As in "This iPhone". */
  thisPhone: string;
}) {
  const track = useCurrentTrack();
  const { devices, busyId } = useConnectDevices();
  const others = devices.filter((entry) => entry.writerId !== device.writerId);
  const hasMusic = track !== null;
  const status = device.reconnecting
    ? "Reconnecting…"
    : `Controlling from ${thisPhone.replace(/^This/, "this")}`;

  return (
    <ConnectSheetLayout>
      <ConnectCard
        name={device.name}
        caption={status}
        track={track}
        icon={deviceIcon(device.kind)}
      >
        {device.canSetVolume && !device.reconnecting && (
          <VolumeSlider
            volume={device.volume}
            onChange={setDeviceVolume}
            onCommit={setDeviceVolume}
          />
        )}
      </ConnectCard>

      <ConnectDeviceList>
        <SheetAction
          icon="phone"
          label={thisPhone}
          detail={hasMusic ? "Move playback here" : undefined}
          pending={busyId !== null && busyId === device.clientId}
          disabled={busyId !== null || (hasMusic && device.reconnecting)}
          onPress={() => (hasMusic ? void playHere() : stopControlling())}
        />
        <DeviceRows devices={others} busyId={busyId} hasMusic={hasMusic} />
        <SheetAction
          icon="close"
          label="Stop Controlling"
          detail={
            track ? `${device.name} plays on` : `${device.name} stays as it is`
          }
          disabled={busyId !== null}
          onPress={stopControlling}
        />
      </ConnectDeviceList>
    </ConnectSheetLayout>
  );
}
