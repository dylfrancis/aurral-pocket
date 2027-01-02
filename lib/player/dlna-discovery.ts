import { describeRenderer, isLanIp, type Renderer } from "@/lib/player/dlna";
import {
  discoverBonjour,
  discoverDlna,
  discoverWifiDlna,
  type BonjourService,
} from "@/modules/cast-devices";

// Only DLNA/UPnP services can explicitly name a description. Other Bonjour
// audio services are hints about where to ask for a renderer over SSDP.
function descriptionLocation({ type, host, port, path }: BonjourService) {
  // WiiM advertises LinkPlay on a different port from its UPnP server
  // and may ignore unicast M-SEARCH. Verify the description before listing it.
  const service = type.toLowerCase().replace(/\.$/, "");
  if (service === "_linkplay._tcp")
    return `http://${host}:49152/description.xml`;
  if (!["_dlna._tcp", "_upnp._tcp"].includes(service)) return null;
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^\/(?!\/)/.test(path) ||
    path.includes("\\")
  )
    return null;
  return `http://${host}:${port}${path}`;
}

/** Publish confirmed receivers as each discovery method answers. */
export async function findRenderers(
  direct: boolean,
  signal: AbortSignal,
  publish: (devices: Renderer[]) => void,
) {
  const devices = new Map<string, Renderer>();
  const locations = new Set<string>();
  async function inspect(location: string) {
    if (signal.aborted || locations.has(location)) return;
    locations.add(location);
    const renderer = await describeRenderer(location, signal).catch(() => null);
    if (signal.aborted || !renderer || devices.has(renderer.endpoint)) return;
    devices.set(renderer.endpoint, renderer);
    publish([...devices.values()]);
  }

  async function bonjour() {
    const services = await discoverBonjour();
    if (signal.aborted) return;
    const hosts = new Set<string>();
    const descriptions = new Set<string>();
    for (const service of services) {
      if (!isLanIp(service.host)) continue;
      hosts.add(service.host);
      const url = descriptionLocation(service);
      if (url) descriptions.add(url);
    }
    await Promise.all([
      ...[...descriptions].map(inspect),
      ...[...hosts].slice(0, 16).map(async (host) => {
        const urls = await discoverDlna(host).catch(() => []);
        if (!signal.aborted) await Promise.all(urls.map(inspect));
      }),
    ]);
    return hosts.size;
  }
  const ssdp = (direct ? discoverWifiDlna() : discoverDlna()).then((urls) =>
    Promise.all(urls.map(inspect)),
  );
  const [primary, secondary] = await Promise.allSettled([ssdp, bonjour()]);
  if (
    primary.status === "rejected" &&
    !devices.size &&
    (secondary.status === "rejected" || !secondary.value)
  )
    throw primary.reason;
  return { found: devices.size > 0, responded: locations.size > 0 };
}
