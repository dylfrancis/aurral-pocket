import * as Burnt from "burnt";
import { useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { PickUpSection } from "@/components/player/PickUpSection";
import { AppIcon } from "@/components/ui/AppIcon";
import {
  AppSheet,
  AppSheetScrollView,
  type Sheet,
} from "@/components/ui/AppSheet";
import { NativeSlider } from "@/components/ui/NativeSlider";
import { SheetAction } from "@/components/ui/SheetAction";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { Fonts, Radius } from "@/constants/theme";
import type { CastSearch } from "@/hooks/player/use-cast-devices";
import { useColors } from "@/hooks/use-colors";
import {
  leaveCastDevice,
  playOnCastDevice,
  setGoogleCast,
  useCastDeviceName,
  useCurrentTrack,
} from "@/lib/player/player";
import {
  pickUpQueue,
  useOtherDevice,
  type OtherDevice,
} from "@/lib/player/queue-sync";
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

function OutputSheetContent({ sheet, output, network }: OutputSheetProps) {
  const colors = useColors();
  const track = useCurrentTrack();
  const casting = useCastDeviceName() !== null;
  const thisPhone = useThisPhone();
  const otherDevice = useOtherDevice();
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
      Burnt.toast({ title: `Couldn't connect to ${name}`, preset: "error" });
    }
  };

  const pickUp = ({ name }: OtherDevice) => {
    sheet.close();
    pickUpQueue().catch(() => {
      Burnt.toast({ title: `Couldn't play from ${name}`, preset: "error" });
    });
  };

  return (
    <View style={styles.content}>
      <Text style={styles.title} accessibilityRole="header">
        Connect
      </Text>

      <View style={[styles.card, { backgroundColor: colors.tagFill }]}>
        <View style={styles.current}>
          <View style={styles.currentText}>
            <Text style={styles.name} numberOfLines={1}>
              {onPhone ? thisPhone : output.name}
            </Text>
            {!onPhone && !casting && <Text variant="caption">{thisPhone}</Text>}
            {track && (
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color: colors.brand }}
              >
                {track.title} – {track.artist}
              </Text>
            )}
          </View>
          <AppIcon
            name={
              casting && connected
                ? CAST_ICONS[connected.kind]
                : OUTPUT_ICONS[output.kind]
            }
            size={40}
            color={colors.brand}
          />
        </View>
        {casting && network.volume !== null && (
          <CastVolume volume={network.volume} />
        )}
      </View>

      <AppSheetScrollView style={styles.devices}>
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
      </AppSheetScrollView>

      {otherDevice && (
        <PickUpSection
          device={otherDevice}
          onPickUp={() => pickUp(otherDevice)}
        />
      )}

      {/* These move only the phone's own audio. */}
      {!casting && outputPicker !== "none" && <OtherOutputsButton />}
    </View>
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

/** Stays where the finger left it until the device reports a new volume. */
function CastVolume({ volume }: { volume: number }) {
  const colors = useColors();
  const [dragged, setDragged] = useState<number | null>(null);
  const [reported, setReported] = useState(volume);
  if (volume !== reported) {
    setReported(volume);
    setDragged(null);
  }
  return (
    <NativeSlider
      min={0}
      max={1}
      value={dragged ?? volume}
      onValueChange={setDragged}
      onSlidingComplete={(value) => {
        setCastVolume(value).catch(() => setDragged(null));
      }}
      filledTrackColor={colors.brand}
      unfilledTrackColor={colors.tagFillPressed}
      thumbColor={colors.text}
      accessibilityLabel="Volume"
    />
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
    Burnt.toast({
      title: "Couldn't open the output switcher",
      preset: "error",
    });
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
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 16,
  },
  title: {
    ...Fonts.bold,
    fontSize: 20,
    lineHeight: 26,
  },
  card: {
    borderRadius: Radius.surface,
    padding: 16,
    gap: 12,
  },
  current: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  currentText: {
    flex: 1,
    gap: 4,
  },
  name: {
    ...Fonts.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  // The card and the button around the list take the rest of the sheet.
  devices: {
    maxHeight: 320,
  },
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
