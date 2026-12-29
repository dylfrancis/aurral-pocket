/**
 * Smaller copies of an image, from the host that serves it. Aurral resizes its
 * own artwork to 128, 256 and 512, and the metadata's hosts name theirs in the
 * URL. Only the size changes: the server chooses the host.
 */

type ImageCopy = { url: string; width: number };

const AURRAL_ARTWORK =
  /\/api\/(?:library\/(?:(?:albums|artists)\/[^/?#]+\/cover|artwork\/[^/?#]+\/[^/?#]+)|playlists\/(?:artwork\/[^/?#]+|flow-templates\/[^/?#]+\/cover|track-artwork\/[^/?#]+)|discover\/playlists\/[^/?#]+\/[^/?#]+\/cover)(?:\?|$)/;
const AURRAL_WIDTHS = [128, 256, 512];

/** What comes before the width in the URL, the width itself, and the rest. */
const HOSTS = [
  {
    // Cover Art Archive thumbnails: `<image id>-250.jpg`, `-500` or `-1200`.
    pattern:
      /^(https?:\/\/(?:coverartarchive\.org\/release|caa\.aurral\.org\/release|imagecache\.lidarr\.audio\/v1\/caa)\/[^/?#]+\/[^/?#]+-)(250|500|1200)(\.[a-z]+)$/i,
    widths: [250, 500],
    sizeOf: (width: number) => `${width}`,
  },
  {
    pattern:
      /^(https?:\/\/[\w-]+\.dzcdn\.net\/images\/[a-z]+\/[0-9a-f]+\/)(\d+)x\d+(-[^/?#]*\.(?:jpg|png))$/i,
    widths: [120, 250, 500],
    sizeOf: (width: number) => `${width}x${width}`,
  },
  {
    pattern:
      /^(https:\/\/is\d+(?:-ssl)?\.mzstatic\.com\/image\/thumb\/[^?#]+\/)(\d+)x\d+(bb\.[a-z]+)$/i,
    widths: [100, 250, 500],
    sizeOf: (width: number) => `${width}x${width}`,
  },
];

/** The copies narrower than the image itself, narrowest first. */
function smallerCopies(url: string): ImageCopy[] {
  if (AURRAL_ARTWORK.test(url)) {
    if (/[?&]w=/.test(url)) return [];
    const joint = url.includes("?") ? "&" : "?";
    return AURRAL_WIDTHS.map((width) => ({
      url: `${url}${joint}w=${width}`,
      width,
    }));
  }
  for (const { pattern, widths, sizeOf } of HOSTS) {
    const match = pattern.exec(url);
    if (!match) continue;
    const [, start, given, end] = match;
    return widths
      .filter((width) => width < Number(given))
      .map((width) => ({ url: `${start}${sizeOf(width)}${end}`, width }));
  }
  return [];
}

/** The smallest copy at least `pixels` wide, or the image itself. */
export function sizedImageUrl(url: string, pixels: number): string {
  return smallerCopies(url).find(({ width }) => width >= pixels)?.url ?? url;
}

/**
 * Every copy of the image, the best for `pixels` first. With no connection
 * only the ones seen before load, and any size beats none.
 */
export function anySizeImageUrls(url: string, pixels: number): string[] {
  const copies = smallerCopies(url);
  const wideEnough = copies.filter(({ width }) => width >= pixels);
  const tooNarrow = copies.filter(({ width }) => width < pixels).reverse();
  return [
    ...wideEnough.map((copy) => copy.url),
    url,
    ...tooNarrow.map((copy) => copy.url),
  ];
}
