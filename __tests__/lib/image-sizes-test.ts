import { sizedImageUrl } from "@/lib/image-sizes";
import { fullSizeCoverUrl } from "@/lib/url";

describe("sizedImageUrl", () => {
  it("appends the smallest matching Aurral width for library and playlist artwork", () => {
    expect(
      sizedImageUrl(
        "https://music.example/api/library/albums/12/cover?v=1",
        96,
      ),
    ).toBe("https://music.example/api/library/albums/12/cover?v=1&w=128");
    expect(
      sizedImageUrl("https://music.example/api/library/artists/7/cover", 240),
    ).toBe("https://music.example/api/library/artists/7/cover?w=256");
    expect(
      sizedImageUrl(
        "https://music.example/api/playlists/artwork/flow-1?v=2",
        450,
      ),
    ).toBe("https://music.example/api/playlists/artwork/flow-1?v=2&w=512");
    expect(
      sizedImageUrl("https://music.example/api/library/albums/12/cover", 900),
    ).toBe("https://music.example/api/library/albums/12/cover");
  });

  it("rewrites Cover Art Archive releases to caa.aurral.org at the needed width", () => {
    const mbid = "11111111-1111-4111-8111-111111111111";
    const origin = `https://coverartarchive.org/release/${mbid}/999-1200.jpg`;
    expect(sizedImageUrl(origin, 200)).toBe(
      `https://caa.aurral.org/release/${mbid}/999-250.jpg`,
    );
    expect(sizedImageUrl(origin, 480)).toBe(
      `https://caa.aurral.org/release/${mbid}/999-500.jpg`,
    );
    expect(
      fullSizeCoverUrl(`https://caa.aurral.org/release/${mbid}/999-250.jpg`),
    ).toBe(`https://coverartarchive.org/release/${mbid}/999.jpg`);
  });

  it("picks sized variants for Deezer and Apple Music covers", () => {
    expect(
      sizedImageUrl(
        "https://cdn-images.dzcdn.net/images/cover/abcdef1234/1000x1000-000000-80-0-0.jpg",
        180,
      ),
    ).toBe(
      "https://cdn-images.dzcdn.net/images/cover/abcdef1234/250x250-000000-80-0-0.jpg",
    );
    expect(
      sizedImageUrl(
        "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/11/22/600x600bb.jpg",
        128,
      ),
    ).toBe(
      "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/11/22/250x250bb.jpg",
    );
  });
});
