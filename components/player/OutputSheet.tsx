import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import {
  AurralDeviceSection,
  ControllingSheet,
} from "@/components/player/AurralDevices";
import {
  ConnectCard,
  ConnectDeviceList,
  ConnectSheetLayout,
  VolumeSlider,
} from "@/components/player/ConnectSheetLayout";
import { useDlnaDevices, DlnaOutput } from "@/components/player/DlnaDevices";
import { PickUpSection } from "@/components/player/PickUpSection";
import { AppIcon } from "@/components/ui/AppIcon";
import { AppSheet, type Sheet } from "@/components/ui/AppSheet";
import { Button } from "@/components/ui/Button";
import { RowMenu } from "@/components/ui/RowMenu";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { SheetAction } from "@/components/ui/SheetAction";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { Radius } from "@/constants/theme";
import type { CastSearch } from "@/hooks/player/use-cast-devices";
import { useColors } from "@/hooks/use-colors";
import { useDeviceName } from "@/hooks/use-device-name";
import { notifyError } from "@/lib/feedback";
import type { Renderer } from "@/lib/player/dlna";
import { usePlaybackSettings } from "@/lib/player/playback-settings";
import {
  canRelayToCast,
  castNeedsRelay,
  leaveCastDevice,
  playOnCastDevice,
  setCastRelay,
  setGoogleCast,
  useCastDeviceName,
  useControlledDevice,
  useCurrentTrack,
} from "@/lib/player/player";
import { useConnectDevices } from "@/lib/player/player-connect";
import { hostOf } from "@/lib/url";
import { useLivePickUp } from "@/hooks/player/use-live-pick-up";
import { pickUpQueue, type OtherDevice } from "@/lib/player/queue-sync";
import {
  OutputPickerView,
  outputPicker,
  showOutputPicker,
  type AudioOutput,
  type AudioOutputKind,
} from "@/modules/audio-output";
import { setCastVolume, type CastDevice } from "@/modules/cast-devices";

const OUTPUT_ICONS: Record<AudioOutputKind, IconKey> = {
  phone: "phone",
  headphones: "headphones",
  remote: "speaker",
  speaker: "speaker",
  tv: "tv",
  car: "car",
};

const CAST_ICONS: Record<CastDevice["kind"], IconKey> = {
  tv: "tv",
  speaker: "speaker",
  group: "speakerGroup",
};

const OTHER_OUTPUTS = IS_IOS
  ? "Bluetooth & AirPlay"
  : "Bluetooth & Other Outputs";

const CAST_UNAVAILABLE =
  "Cast devices can’t reach Aurral through Tailscale or a client certificate, so Cast isn’t available on this connection.";

type OutputSheetProps = {
  sheet: Sheet;
  output: AudioOutput;
  network: CastSearch;
};

/** Apps can't list the system's outputs, so those keep their own picker. */
export function OutputSheet({ sheet, output, network }: OutputSheetProps) {
  return (
    <AppSheet sheet={sheet}>
      <OutputSheetContent sheet={sheet} output={output} network={network} />
    </AppSheet>
  );
}

function OutputSheetContent(props: OutputSheetProps) {
  const controlled = useControlledDevice();
  const thisPhone = `This ${useDeviceName()}`;
  const [recent] = useState(controlled?.dlna);
  // Only the phone's own audio goes to Cast, Bluetooth and AirPlay.
  if (controlled?.dlna)
    return <DlnaOutput name={controlled.name} thisPhone={thisPhone} />;
  if (controlled) {
    return <ControllingSheet device={controlled} thisPhone={thisPhone} />;
  }
  return <PhoneOutputs {...props} thisPhone={thisPhone} recent={recent} />;
}

function PhoneOutputs({
  sheet,
  output,
  network,
  thisPhone,
  recent,
}: OutputSheetProps & { thisPhone: string; recent?: Renderer }) {
  const track = useCurrentTrack();
  const casting = useCastDeviceName() !== null;
  const otherDevice = useLivePickUp();
  const dlna = useDlnaDevices(
    !casting && !!track && !track.isClip && !castNeedsRelay(),
    recent,
  );
  const aurralDevices = useConnectDevices().devices;
  const empty =
    !casting &&
    !aurralDevices.length &&
    !network.devices.length &&
    !dlna.devices.length;
  const { castRelayDevices } = usePlaybackSettings();
  const [connectingId, setConnectingId] = useState<string | null>(null);

  const connecting = connectingId !== null || dlna.connecting !== null;
  const connected = network.devices.find((device) => device.connected);
  const listedDevices = network.devices.filter(
    (device) => !(casting && device.connected),
  );
  const onPhone = !casting && output.kind === "phone";

  const playOn = async ({ id, name }: CastDevice) => {
    setConnectingId(id);
    const didConnect = await playOnCastDevice(id);
    setConnectingId(null);
    if (!didConnect) {
      // Android shows a toast's title alone.
      notifyError(`Couldn't connect to ${name}`);
    }
  };

  const connect = (device: CastDevice) => {
    if (!castNeedsRelay() || castRelayDevices.includes(device.id)) {
      void playOn(device);
      return;
    }
    // Asked once per device: the answer is its relay switch.
    Alert.alert(
      `Relay to “${device.name}”?`,
      "Cast devices can’t reach Aurral through Tailscale or a client certificate, so this phone passes the music on. It uses more battery while it plays.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Relay",
          onPress: () => {
            setCastRelay(device.id, true);
            void playOn(device);
          },
        },
      ],
    );
  };

  const relayMenu = ({ id, name }: CastDevice) =>
    canRelayToCast ? (
      <RowMenu
        accessibilityLabel={`More for ${name}`}
        actions={[
          {
            key: "relay",
            label: "Relay Through This Phone",
            // Android's menus mark an item that's on with a ✓ for its icon.
            icon: castRelayDevices.includes(id) ? "check" : "phone",
            onPress: () => setCastRelay(id, !castRelayDevices.includes(id)),
          },
        ]}
      />
    ) : null;

  const pickUp = ({ name }: OtherDevice) => {
    sheet.close();
    pickUpQueue().catch(() => {
      notifyError(`Couldn't play from ${name}`);
    });
  };

  return (
    <ConnectSheetLayout>
      <ConnectCard
        name={onPhone ? thisPhone : output.name}
        caption={!onPhone && !casting ? thisPhone : null}
        track={track}
        icon={
          casting && connected
            ? CAST_ICONS[connected.kind]
            : OUTPUT_ICONS[output.kind]
        }
        // The device playing is the card, not a row.
        menu={casting && connected ? relayMenu(connected) : null}
      >
        {casting && network.volume !== null && (
          <VolumeSlider volume={network.volume} onCommit={setCastVolume} />
        )}
      </ConnectCard>

      <ConnectDeviceList>
        <AurralDeviceSection hasMusic={track !== null} thisPhone={thisPhone} />
        {network.status === "unavailable" && (
          <Text variant="caption" style={styles.noDevices}>
            {CAST_UNAVAILABLE}
          </Text>
        )}
        {casting && (
          <SheetAction
            icon="phone"
            label={thisPhone}
            disabled={connecting}
            onPress={() => void leaveCastDevice().catch(() => {})}
          />
        )}
        {listedDevices.length > 0 && <SectionLabel>Google Cast</SectionLabel>}
        {listedDevices.map((device) => (
          <View key={device.id} style={styles.deviceRow}>
            <View style={styles.deviceAction}>
              <SheetAction
                icon={CAST_ICONS[device.kind]}
                label={
                  device.id === connectingId
                    ? `Connecting to ${device.name}…`
                    : device.name
                }
                disabled={connecting}
                onPress={() => connect(device)}
              />
            </View>
            {relayMenu(device)}
          </View>
        ))}
        {dlna.devices.length > 0 && <SectionLabel>DLNA</SectionLabel>}
        {dlna.devices.map((device) => (
          <View key={device.endpoint} style={styles.deviceRow}>
            <View style={styles.deviceAction}>
              <SheetAction
                icon="speaker"
                label={device.name}
                detail={hostOf(device.endpoint)}
                pending={dlna.connecting === device.endpoint}
                disabled={connecting}
                onPress={() => void dlna.connect(device)}
              />
            </View>
            <RowMenu
              accessibilityLabel={`More for ${device.name}`}
              actions={[
                {
                  key: "forget",
                  label: "Forget Device",
                  icon: "removeFromList",
                  disabled: connecting || dlna.searching,
                  onPress: () => dlna.forget(device),
                },
              ]}
            />
          </View>
        ))}
        {empty && network.status === "searching" && <DevicesSkeleton />}
        {empty &&
          !dlna.loading &&
          !dlna.searching &&
          network.status !== "searching" &&
          network.status !== "unavailable" && (
            <Text variant="caption" style={styles.noDevices}>
              {dlna.message ||
                (network.status === "failed"
                  ? "Couldn't look for Cast devices"
                  : "No devices found")}
            </Text>
          )}
        {network.status === "off" && (
          <SheetAction
            icon="search"
            label="Enable Google Cast"
            detail="Google may collect usage data"
            onPress={() => void setGoogleCast(true).catch(() => {})}
          />
        )}
      </ConnectDeviceList>

      {otherDevice && (
        <PickUpSection
          device={otherDevice}
          onPickUp={() => pickUp(otherDevice)}
        />
      )}

      {/* These move only the phone's own audio. */}
      {!casting && outputPicker !== "none" && <OtherOutputsButton />}
      {dlna.available && (
        <Button
          title={dlna.searching ? "Finding Devices…" : "Find Devices"}
          accessibilityRole="button"
          accessibilityState={{ busy: dlna.searching }}
          disabled={connecting || dlna.loading || dlna.searching}
          onPress={dlna.search}
        />
      )}
    </ConnectSheetLayout>
  );
}

function DevicesSkeleton() {
  // The skeleton's own gray is the sheet's in the dark theme.
  const fill = { backgroundColor: useColors().tagFill };
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Looking for Cast devices"
    >
      {[140, 180].map((width) => (
        <View key={width} style={styles.skeletonRow}>
          <Skeleton width={20} height={20} borderRadius={4} style={fill} />
          <Skeleton width={width} height={14} borderRadius={4} style={fill} />
        </View>
      ))}
    </View>
  );
}

/** On iOS, AirPlay's own button lies over the label and takes the tap. */
function OtherOutputsButton() {
  const colors = useColors();
  const label = (
    <>
      <AppIcon name="otherOutputs" size={22} color={colors.text} />
      <Text variant="caption" style={{ color: colors.text }}>
        {OTHER_OUTPUTS}
      </Text>
    </>
  );
  const fill = [styles.otherOutputs, { backgroundColor: colors.tagFill }];

  if (OutputPickerView) {
    return (
      <View style={fill}>
        <View style={styles.label} accessibilityElementsHidden>
          {label}
        </View>
        <OutputPickerView
          style={StyleSheet.absoluteFill}
          accessible
          accessibilityRole="button"
          accessibilityLabel={OTHER_OUTPUTS}
        />
      </View>
    );
  }
  return (
    <Pressable
      onPress={openSwitcher}
      accessibilityRole="button"
      accessibilityLabel={OTHER_OUTPUTS}
      style={({ pressed }) => [fill, pressed && styles.pressed]}
    >
      <View style={styles.label}>{label}</View>
    </Pressable>
  );
}

function openSwitcher() {
  const failed = () =>
    // Android shows a toast's title alone.
    notifyError("Couldn't open the output switcher");
  showOutputPicker().then((shown) => {
    if (!shown) failed();
  }, failed);
}

const styles = StyleSheet.create({
  // Matches SheetAction's row: its 12 of padding around a 21 line.
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 45,
  },
  noDevices: {
    paddingVertical: 12,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  deviceAction: {
    flex: 1,
    // A sheet measures its rows before it has a width, and with flex alone
    // the text keeps that first, full width and runs past the row's end.
    flexShrink: 1,
  },
  otherOutputs: {
    borderRadius: Radius.compact,
  },
  label: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 12,
  },
  pressed: {
    opacity: 0.6,
  },
});
