import bonjourTypes from "@/modules/cast-devices/bonjour.json";
import { fetch } from "expo/fetch";
import { findRenderers } from "@/lib/player/dlna-discovery";
import {
  discoverBonjour,
  discoverDlna,
  discoverWifiDlna,
} from "@/modules/cast-devices";

const receiver = {
  host: "192.168.1.25",
  type: "_dlna._tcp",
  port: 1400,
  path: "/description.xml",
};
const location = "http://192.168.1.25:1400/description.xml";
const xml =
  '<root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Den</friendlyName><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/transport</controlURL></service></serviceList></device></root>';
const publish = jest.fn();
beforeEach(() => jest.clearAllMocks());
function reply(body = xml) {
  jest
    .mocked(fetch)
    .mockResolvedValueOnce({ ok: true, text: async () => body } as Awaited<
      ReturnType<typeof fetch>
    >);
}

it("uses the Bonjour description when the Wi-Fi search fails", async () => {
  jest.mocked(discoverWifiDlna).mockRejectedValueOnce(new Error("unavailable"));
  jest.mocked(discoverBonjour).mockResolvedValueOnce([receiver]);
  reply();
  await findRenderers(true, new AbortController().signal, publish);
  expect(fetch).toHaveBeenCalledWith(location, expect.anything());
  expect(publish).toHaveBeenCalledWith([
    expect.objectContaining({
      name: "Den",
      endpoint: "http://192.168.1.25:1400/transport",
    }),
  ]);
});

it("checks each local audio host once and merges identical SSDP results", async () => {
  jest.mocked(discoverBonjour).mockResolvedValueOnce([
    { ...receiver, type: "_raop._tcp", path: "/admin" },
    { ...receiver, type: "_airplay._tcp" },
    { ...receiver, host: "203.0.113.1" },
  ]);
  jest.mocked(discoverWifiDlna).mockResolvedValueOnce([location]);
  jest.mocked(discoverDlna).mockResolvedValueOnce([location]);
  reply();
  await findRenderers(true, new AbortController().signal, publish);
  expect(discoverDlna).toHaveBeenCalledTimes(1);
  expect(discoverDlna).toHaveBeenCalledWith(receiver.host);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledTimes(1);
});

it("doesn't list an AirPlay speaker without a DLNA renderer", async () => {
  jest
    .mocked(discoverBonjour)
    .mockResolvedValueOnce([{ ...receiver, type: "_airplay._tcp" }]);
  await findRenderers(true, new AbortController().signal, publish);
  expect(publish).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps SSDP results if Bonjour is unavailable", async () => {
  jest.mocked(discoverBonjour).mockRejectedValueOnce(new Error("unavailable"));
  jest.mocked(discoverDlna).mockResolvedValueOnce([location]);
  reply();
  await findRenderers(false, new AbortController().signal, publish);
  expect(publish).toHaveBeenCalledTimes(1);
});

it("discards late results after the sheet closes", async () => {
  const controller = new AbortController();
  jest.mocked(discoverBonjour).mockResolvedValueOnce([receiver]);
  jest.mocked(discoverWifiDlna).mockResolvedValueOnce([location]);
  const pending = findRenderers(true, controller.signal, publish);
  controller.abort();
  await pending;
  expect(discoverDlna).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it("finds WiiM through LinkPlay when direct SSDP gets no response", async () => {
  expect(bonjourTypes).toContain("_linkplay._tcp");
  jest
    .mocked(discoverBonjour)
    .mockResolvedValueOnce([
      { host: receiver.host, type: "_linkplay._tcp", port: 59152, path: "" },
    ]);
  reply(
    xml
      .replace("Den", "WiiM")
      .replace("/transport", "/upnp/control/rendertransport1"),
  );
  await findRenderers(true, new AbortController().signal, publish);
  expect(fetch).toHaveBeenCalledWith(
    "http://192.168.1.25:49152/description.xml",
    expect.anything(),
  );
  expect(publish).toHaveBeenCalledWith([
    expect.objectContaining({
      name: "WiiM",
      endpoint: "http://192.168.1.25:49152/upnp/control/rendertransport1",
    }),
  ]);
});

it("requires a DLNA renderer even when a device advertises LinkPlay", async () => {
  jest
    .mocked(discoverBonjour)
    .mockResolvedValueOnce([
      { host: receiver.host, type: "_linkplay._tcp", port: 59152, path: "" },
    ]);
  reply(xml.replace("MediaRenderer", "MediaServer"));
  await findRenderers(true, new AbortController().signal, publish);
  expect(publish).not.toHaveBeenCalled();
});
