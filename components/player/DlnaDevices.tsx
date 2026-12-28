import Constants from "expo-constants";
import { useCallback, useEffect, useRef, useState } from "react";
import { activeAccountId } from "@/lib/account-scope";
import { useAccountStore } from "@/lib/account-store";
import {
  receivers,
  rememberReceivers,
  sameReceiver,
} from "@/lib/player/dlna-receivers";
import {
  ConnectCard,
  ConnectDeviceList,
  ConnectSheetLayout,
} from "@/components/player/ConnectSheetLayout";
import { SheetAction } from "@/components/ui/SheetAction";
import { IS_IOS } from "@/constants/platform";
import { notifyError } from "@/lib/feedback";
import { describeRenderer, type Renderer } from "@/lib/player/dlna";
import { findRenderers } from "@/lib/player/dlna-discovery";
import { connectDlna, leaveDlna } from "@/lib/player/dlna-playback";
import { useCurrentTrack } from "@/lib/player/player";
import {
  canSearchDlna,
  stopBonjour,
  canSearchWifiDlna,
  stopWifiDlna,
} from "@/modules/cast-devices";

const multicast =
  canSearchDlna && (!IS_IOS || Constants.expoConfig?.extra?.iosDlnaDiscovery);

const direct = IS_IOS && !multicast && canSearchWifiDlna;
const discovery = multicast || direct;

export function useDlnaDevices(enabled: boolean, recent?: Renderer) {
  const account = activeAccountId();
  const saved = useAccountStore(receivers);
  const available = enabled && !!discovery;
  const [temporary, setTemporary] = useState<Renderer[]>(
    recent ? [recent] : [],
  );
  const [attempt, setAttempt] = useState(0);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const [connecting, setConnecting] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    if (!current.current) return;
    current.current.abort();
    current.current = null;
    stopBonjour();
    if (direct) stopWifiDlna();
  }, []);

  useEffect(() => {
    if (!available) return;
    const controller = new AbortController();
    const { signal } = controller;
    current.current = controller;
    async function run() {
      await receivers.load(account);
      if (signal.aborted) return;
      if (!attempt && (recent || receivers.get(account)?.length)) return;
      setSearching(true);
      const { found, responded } = await findRenderers(
        direct,
        signal,
        (devices) => {
          if (signal.aborted) return;
          setTemporary(devices);
          void rememberReceivers(account, devices);
        },
      );
      if (!signal.aborted && !found && responded)
        setMessage("Couldn’t read a compatible DLNA renderer description.");
    }
    void run()
      .catch(() => {
        if (!signal.aborted)
          setMessage(
            "Couldn’t search for DLNA devices. Check local network access.",
          );
      })
      .finally(() => {
        if (!signal.aborted) setSearching(false);
      });
    return cancel;
  }, [available, attempt, account, recent, cancel]);

  function search() {
    setMessage("");
    setSearching(true);
    setAttempt((value) => value + 1);
  }

  async function connect(device: Renderer) {
    cancel();
    setSearching(false);
    setConnecting(device.endpoint);
    try {
      // DHCP can assign yesterday's address to a different device. Read the
      // description again before handing over an authenticated stream.
      const live = device.location
        ? await describeRenderer(device.location)
        : device;
      if (
        (device.udn ? device.udn !== live.udn : !sameReceiver(device, live)) ||
        account !== activeAccountId()
      ) {
        notifyError("Receiver changed. Use Find Devices to refresh.");
        return;
      }
      if (!(await connectDlna(live)))
        notifyError("Couldn’t play on " + device.name);
    } catch {
      notifyError(
        "Couldn’t reach " + device.name + ". Use Find Devices to refresh.",
      );
    } finally {
      setConnecting(null);
    }
  }

  function forget(device: Renderer) {
    setTemporary((list) =>
      list.filter((item) => item.endpoint !== device.endpoint),
    );
    void receivers.update(account, (list) =>
      list.filter((item) => item.endpoint !== device.endpoint),
    );
  }
  // Descriptions with query parameters stay in memory for this sheet only.
  const devices = [...(saved ?? [])];
  for (const item of temporary) {
    if (
      !devices.some(
        (other) =>
          other.endpoint === item.endpoint || sameReceiver(other, item),
      )
    )
      devices.push(item);
  }
  return {
    devices: enabled ? devices : [],
    available,
    searching: available && searching,
    loading: available && !saved,
    message,
    search,
    connect,
    connecting,
    forget,
  };
}

export function DlnaOutput({
  name,
  thisPhone,
}: {
  name: string;
  thisPhone: string;
}) {
  const track = useCurrentTrack();
  const [leaving, setLeaving] = useState(false);
  return (
    <ConnectSheetLayout>
      <ConnectCard name={name} icon="speaker" caption="DLNA" track={track} />
      <ConnectDeviceList>
        <SheetAction
          icon="phone"
          label={thisPhone}
          pending={leaving}
          onPress={() => {
            setLeaving(true);
            void leaveDlna().finally(() => setLeaving(false));
          }}
        />
      </ConnectDeviceList>
    </ConnectSheetLayout>
  );
}
