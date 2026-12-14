import { Alert, View, type AlertButton } from "react-native";
import {
  ConnectCard,
  ConnectDeviceList,
  ConnectSheetLayout,
  VolumeSlider,
} from "@/components/player/ConnectSheetLayout";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { SheetAction } from "@/components/ui/SheetAction";
import type { IconKey } from "@/constants/icons";
import { IS_ANDROID } from "@/constants/platform";
import { useCurrentTrack, type ControlledDevice } from "@/lib/player/player";
import {
  controlDevice,
  moveHere,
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
 * An idle device takes the music. One with music of its own asks: bring its
 * music here, send the phone's there, or control it as it is.
 */
function pickDevice(
  device: ConnectDeviceSummary,
  hasMusic: boolean,
  thisPhone: string,
): void {
  if (!device.hasQueue) {
    void (hasMusic ? moveToDevice : controlDevice)(device.clientId);
    return;
  }
  const song = device.trackTitle ? `“${device.trackTitle}”` : null;
  const doing = song
    ? device.isPlaying
      ? `It's playing ${song}. `
      : `It has ${song} paused. `
    : "";
  const here = thisPhone.replace(/^This/, "this");
  const actions: AlertButton[] = [
    {
      text: "Move Playback Here",
      onPress: () => void moveHere(device.clientId),
    },
    ...(hasMusic
      ? [
          {
            text: "Move Playback There",
            onPress: () => void moveToDevice(device.clientId),
          },
        ]
      : []),
    {
      text: `Control ${device.name}`,
      onPress: () => void controlDevice(device.clientId),
    },
  ];
  const cancel: AlertButton = { text: "Cancel", style: "cancel" };
  Alert.alert(
    `Control “${device.name}”?`,
    `${doing}Move Playback Here pauses it and plays its music on ${here}.${
      hasMusic ? " Move Playback There plays this music there instead." : ""
    }`,
    // Android shows three buttons at most; a tap outside cancels there.
    IS_ANDROID && actions.length > 2 ? actions : [cancel, ...actions],
    { cancelable: true },
  );
}

type DeviceRowsProps = {
  devices: ConnectDeviceSummary[];
  busyId: string | null;
  /** Music the device would take in place of its own. */
  hasMusic: boolean;
  /** As in "This iPhone". */
  thisPhone: string;
};

function DeviceRows({ devices, busyId, hasMusic, thisPhone }: DeviceRowsProps) {
  return devices.map((device) => (
    <SheetAction
      key={device.clientId}
      icon={deviceIcon(device.kind)}
      label={device.name}
      detail={deviceDetail(device, hasMusic)}
      pending={device.clientId === busyId}
      disabled={busyId !== null}
      onPress={() => pickDevice(device, hasMusic, thisPhone)}
    />
  ));
}

/** The account's other players, listed while the phone plays itself. */
export function AurralDeviceSection({
  hasMusic,
  thisPhone,
}: {
  hasMusic: boolean;
  /** As in "This iPhone". */
  thisPhone: string;
}) {
  const { devices, busyId } = useConnectDevices();
  if (devices.length === 0) return null;
  return (
    <View>
      <SectionLabel>Aurral Devices</SectionLabel>
      <DeviceRows
        devices={devices}
        busyId={busyId}
        hasMusic={hasMusic}
        thisPhone={thisPhone}
      />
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
        <DeviceRows
          devices={others}
          busyId={busyId}
          hasMusic={hasMusic}
          thisPhone={thisPhone}
        />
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
