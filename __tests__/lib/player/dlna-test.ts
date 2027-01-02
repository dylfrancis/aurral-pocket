import { fetch } from "expo/fetch";
import {
  describeRenderer,
  loadRenderer,
  seconds,
  seekRenderer,
} from "@/lib/player/dlna";
import type { PlayerTrack } from "@/lib/player/track-item";

const location = "http://192.168.1.25:1400/xml/description.xml";
const service = "urn:schemas-upnp-org:service:AVTransport:1";
const device = {
  name: "Kitchen & Dining",
  endpoint: "http://192.168.1.25:1400/transport",
  service,
};
function reply(body: string) {
  jest
    .mocked(fetch)
    .mockResolvedValueOnce({ ok: true, text: async () => body } as Awaited<
      ReturnType<typeof fetch>
    >);
}
function description(path: string) {
  return `<root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Kitchen &amp; Dining</friendlyName><serviceList><service><serviceType>${service}</serviceType><controlURL>${path}</controlURL></service></serviceList></device></root>`;
}
it("resolves AVTransport paths relative to the device description", async () => {
  reply(description("../transport"));
  expect(await describeRenderer(location)).toEqual({ ...device, location });
});
it("rejects remote descriptions and control addresses on another host", async () => {
  await expect(
    describeRenderer("https://example.com/device.xml"),
  ).rejects.toThrow();
  reply(description("http://192.168.1.26/control"));
  await expect(describeRenderer(location)).rejects.toThrow();
});
it("escapes URI parameters and nested DIDL, keeping the type outside the URI", async () => {
  reply("");
  await loadRenderer(
    device,
    { title: "A & B", artist: "X", album: "Y" } as PlayerTrack,
    "https://music/1?a=b&c=d#type=audio/flac",
  );
  const request = jest.mocked(fetch).mock.lastCall![1];
  expect(request?.body).toContain(
    "<CurrentURI>https://music/1?a=b&amp;c=d</CurrentURI>",
  );
  expect(request?.body).toContain("A &amp;amp; B");
  expect(request?.body).toContain("http-get:*:audio/flac:*");
  expect(request?.headers).toMatchObject({
    SOAPAction: '"' + service + '#SetAVTransportURI"',
  });
});
it("formats seeks and reads fractional position reports", async () => {
  reply("");
  await seekRenderer(device, 3723.8);
  expect(jest.mocked(fetch).mock.lastCall![1]?.body).toContain(
    "<Target>01:02:03</Target>",
  );
  expect(seconds("01:02:03.8")).toBe(3723.8);
  expect(seconds("NOT_IMPLEMENTED")).toBeNull();
});
