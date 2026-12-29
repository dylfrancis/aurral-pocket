import { anySizeImageUrls, sizedImageUrl } from "@/lib/image-sizes";

const COVER = "https://music.example/api/library/albums/12/cover";
const ARCHIVE =
  "https://coverartarchive.org/release/11111111-1111-4111-8111-111111111111/999";
const DEEZER = "https://cdn-images.dzcdn.net/images/cover/abcdef1234";
const APPLE =
  "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/11/22/cover.jpg";

describe("sizedImageUrl", () => {
  it.each([
    [`${COVER}?v=1`, 96, `${COVER}?v=1&w=128`],
    [COVER, 240, `${COVER}?w=256`],
    [
      "/api/playlists/artwork/flow-1",
      450,
      "/api/playlists/artwork/flow-1?w=512",
    ],
    [`${ARCHIVE}-1200.jpg`, 200, `${ARCHIVE}-250.jpg`],
    [
      `${DEEZER}/1000x1000-000000-80-0-0.jpg`,
      180,
      `${DEEZER}/250x250-000000-80-0-0.jpg`,
    ],
    [`${APPLE}/600x600bb.jpg`, 128, `${APPLE}/250x250bb.jpg`],
  ])(
    "asks for the smallest copy of %s at least %i wide",
    (url, pixels, sized) => {
      expect(sizedImageUrl(url, pixels)).toBe(sized);
    },
  );

  it.each([
    ["wider than any copy", COVER, 900],
    ["already no bigger than needed", `${ARCHIVE}-250.jpg`, 450],
    ["an archive original, which names no size", `${ARCHIVE}.jpg`, 100],
    ["one of Aurral's copies already", `${COVER}?v=1&w=256`, 450],
    ["on a host with no smaller copies", "https://covers.example/a.jpg", 100],
  ])("leaves an image alone when it's %s", (_reason, url, pixels) => {
    expect(sizedImageUrl(url, pixels)).toBe(url);
  });

  // The privacy policy says the server picks the hosts images come from.
  it("never moves an image to another host", () => {
    for (const url of [`${ARCHIVE}-1200.jpg`, `${DEEZER}/500x500-0.jpg`]) {
      for (const copy of anySizeImageUrls(url, 100)) {
        expect(new URL(copy).host).toBe(new URL(url).host);
      }
    }
  });
});

it("lists every copy with no connection, wide enough ones first", () => {
  expect(anySizeImageUrls(COVER, 200)).toEqual([
    `${COVER}?w=256`,
    `${COVER}?w=512`,
    COVER,
    `${COVER}?w=128`,
  ]);
});
