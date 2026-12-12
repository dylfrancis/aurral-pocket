import { useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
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
import { PickUpSection } from "@/components/player/PickUpSection";
import { AppIcon } from "@/components/ui/AppIcon";
import { AppSheet, type Sheet } from "@/components/ui/AppSheet";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { SheetAction } from "@/components/ui/SheetAction";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { Radius } from "@/constants/theme";
import type { CastSearch } from "@/hooks/player/use-cast-devices";
import { useColors } from "@/hooks/use-colors";
import { notifyError } from "@/lib/feedback";
import {
  leaveCastDevice,
  playOnCastDevice,
  setGoogleCast,
  useCastDeviceName,
  useControlledDevice,
  useCurrentTrack,
} from "@/lib/player/player";
import { useConnectDevices } from "@/lib/player/player-connect";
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
  const thisPhone = useThisPhone();
  // Only the phone's own audio goes to Cast, Bluetooth and AirPlay.
  if (controlled) {
    return <ControllingSheet device={controlled} thisPhone={thisPhone} />;
  }
  return <PhoneOutputs {...props} thisPhone={thisPhone} />;
}

function PhoneOutputs({
  sheet,
  output,
  network,
  thisPhone,
}: OutputSheetProps & { thisPhone: string }) {
  const track = useCurrentTrack();
  const casting = useCastDeviceName() !== null;
  const otherDevice = useLivePickUp();
  const aurralDevices = useConnectDevices().devices.length > 0;
  const [connectingId, setConnectingId] = useState<string | null>(null);

  const connected = network.devices.find((device) => device.connected);
  const listedDevices = network.devices.filter(
    (device) => !(casting && device.connected),
  );
  const onPhone = !casting && output.kind === "phone";

  const connect = async ({ id, name }: CastDevice) => {
    setConnectingId(id);
    const didConnect = await playOnCastDevice(id);
    setConnectingId(null);
    if (!didConnect) {
      // Android shows a toast's title alone.
      notifyError(`Couldn't connect to ${name}`);
    }
  };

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
      >
        {casting && network.volume !== null && (
          <VolumeSlider volume={network.volume} onCommit={setCastVolume} />
        )}
      </ConnectCard>

      <ConnectDeviceList>
        <AurralDeviceSection hasMusic={track !== null} />
        {aurralDevices && network.status !== "unavailable" && (
          <SectionLabel>Cast</SectionLabel>
        )}
        {casting && (
          <SheetAction
            icon="phone"
            label={thisPhone}
            disabled={connectingId !== null}
            onPress={() => void leaveCastDevice().catch(() => {})}
          />
        )}
        {listedDevices.map((device) => (
          <SheetAction
            key={device.id}
            icon={CAST_ICONS[device.kind]}
            label={
              device.id === connectingId
                ? `Connecting to ${device.name}…`
                : device.name
            }
            disabled={connectingId !== null}
            onPress={() => void connect(device)}
          />
        ))}
        {network.status === "off" && (
          <SheetAction
            icon="search"
            label="Find Cast Devices"
            detail="Google may collect usage data"
            onPress={() => void setGoogleCast(true).catch(() => {})}
          />
        )}
        {!casting && network.status === "searching" && <DevicesSkeleton />}
        {!casting && network.status === "failed" && (
          <Text variant="caption" style={styles.noDevices}>
            {"Couldn't look for Cast devices"}
          </Text>
        )}
        {!casting &&
          network.status === "searched" &&
          network.devices.length === 0 && (
            <Text variant="caption" style={styles.noDevices}>
              No Cast devices found
            </Text>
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

function useThisPhone(): string {
  const { width, height } = useWindowDimensions();
  if (Platform.OS === "ios")
    return Platform.isPad ? "This iPad" : "This iPhone";
  return Math.min(width, height) >= 600 ? "This tablet" : "This phone";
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
