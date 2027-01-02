import { DOMParser } from "@xmldom/xmldom";
import { fetch } from "expo/fetch";
import { URL } from "whatwg-url-minimum";
import type { PlayerTrack } from "@/lib/player/track-item";

export type Renderer = {
  name: string;
  endpoint: string;
  service: string;
  location?: string;
  udn?: string;
};

async function request(
  url: string,
  body?: string,
  action?: string,
  signal?: AbortSignal,
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  const timeout = setTimeout(() => controller.abort(), body ? 7000 : 3500);
  try {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      redirect: "error",
      credentials: "omit",
      signal: controller.signal,
      headers: action
        ? {
            "Content-Type": 'text/xml; charset="utf-8"',
            SOAPAction: '"' + action + '"',
          }
        : undefined,
      body,
    });
    if (!response.ok) throw new Error("DLNA request failed");
    const xml = await response.text();
    if (xml.length > 512000 || /<!DOCTYPE/i.test(xml))
      throw new Error("Invalid device response");
    return xml;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function parse(xml: string) {
  return new DOMParser({ errorHandler: () => {} }).parseFromString(
    xml,
    "text/xml",
  );
}
function field(node: Document | Element, key: string) {
  return (
    node.getElementsByTagNameNS("*", key).item(0)?.textContent?.trim() ?? ""
  );
}

export function isLanIp(host: string) {
  const parts = host.split(".");
  if (
    parts.length !== 4 ||
    !parts.every(
      (part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255,
    )
  )
    return false;
  const [a, b] = parts.map(Number);
  return (
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 169 && b === 254)
  );
}

function localAddress(url: URL) {
  return (
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    isLanIp(url.hostname)
  );
}

export async function describeRenderer(
  location: string,
  signal?: AbortSignal,
): Promise<Renderer> {
  const address = new URL(location);
  if (!localAddress(address)) throw new Error("Expected a LAN address");
  const doc = parse(await request(address.href, undefined, undefined, signal));
  const base = new URL(field(doc, "URLBase") || address.href);
  const devices = doc.getElementsByTagNameNS("*", "device");
  for (let i = 0; i < devices.length; i++) {
    const device = devices.item(i)!;
    if (
      !/^urn:schemas-upnp-org:device:MediaRenderer:\d+$/.test(
        field(device, "deviceType"),
      )
    )
      continue;
    const services = device.getElementsByTagNameNS("*", "service");
    for (let j = 0; j < services.length; j++) {
      const node = services.item(j)!;
      const service = field(node, "serviceType");
      const path = field(node, "controlURL");
      if (
        !path ||
        !/^urn:schemas-upnp-org:service:AVTransport:\d+$/.test(service)
      )
        continue;
      const endpoint = new URL(path, base.href);
      if (localAddress(endpoint) && endpoint.hostname === address.hostname) {
        return {
          location: address.href,
          udn: field(device, "UDN") || undefined,
          name: field(device, "friendlyName") || address.hostname,
          endpoint: endpoint.href,
          service,
        };
      }
    }
  }
  throw new Error("No AVTransport service");
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function transport(
  { endpoint, service }: Renderer,
  action: string,
  args: Record<string, string> = {},
) {
  const fields = Object.entries(args)
    .map(([key, value]) => `<${key}>${escapeXml(value)}</${key}>`)
    .join("");
  const body = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${service}"><InstanceID>0</InstanceID>${fields}</u:${action}></s:Body></s:Envelope>`;
  const xml = await request(endpoint, body, service + "#" + action);
  const doc = xml ? parse(xml) : null;
  if (doc?.getElementsByTagNameNS("*", "Fault").length)
    throw new Error("DLNA action failed");
  return (key: string) => (doc ? field(doc, key) : "");
}

export function seconds(value: string) {
  if (!/^\d+:\d\d:\d\d(?:\.\d+)?$/.test(value)) return null;
  return value.split(":").reduce((n, part) => n * 60 + Number(part), 0);
}

export function seekRenderer(device: Renderer, position: number) {
  const n = Math.max(0, Math.floor(position));
  const target = [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
  return transport(device, "Seek", { Unit: "REL_TIME", Target: target });
}

export async function loadRenderer(
  device: Renderer,
  item: PlayerTrack,
  url: string,
) {
  const [uri, type] = url.split("#type=");
  if (!/^https?:\/\//i.test(uri)) throw new Error("Unreachable stream");
  const metadata = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="1" parentID="0" restricted="1"><dc:title>${escapeXml(item.title)}</dc:title><upnp:artist>${escapeXml(item.artist)}</upnp:artist><upnp:album>${escapeXml(item.album)}</upnp:album><upnp:class>object.item.audioItem.musicTrack</upnp:class><res protocolInfo="http-get:*:${escapeXml(type || "*")}:*">${escapeXml(uri)}</res></item></DIDL-Lite>`;
  await transport(device, "SetAVTransportURI", {
    CurrentURI: uri,
    CurrentURIMetaData: metadata,
  });
  return uri;
}
