/**
 * Picks the smallest image variant at least `pixels` wide for Aurral's own
 * artwork endpoints and the external CDNs it serves. Mirrors Aurral's
 * `lib/imageSizes.ts`.
 */

const AURRAL_WIDTHS = [128, 256, 512] as const;
const AURRAL_SIZABLE_PATH =
  /\/api\/(?:library\/(?:(?:albums|artists)\/[^/?#]+\/cover|artwork\/[^/?#]+\/[^/?#]+)|playlists\/(?:artwork\/[^/?#]+|flow-templates\/[^/?#]+\/cover|track-artwork\/[^/?#]+)|discover\/playlists\/[^/?#]+\/[^/?#]+\/cover)(?:\?|$)/;

const FANART = /^(https?:\/\/assets\.fanart\.tv)\/fanart\//i;
const FANART_SQUARE =
  /^https?:\/\/assets\.fanart\.tv\/fanart\/music\/[^/?#]+\/(?:albumcover|artistthumb)\//i;
const DEEZER =
  /^(https?:\/\/[\w-]+\.dzcdn\.net\/images\/[a-z]+\/[0-9a-f]+\/)(\d+)x\d+(-[^/?#]*\.(?:jpg|png))$/i;
const DEEZER_WIDTHS = [120, 250, 500, 1000] as const;
const APPLE_COVER =
  /^(https:\/\/is\d+(?:-ssl)?\.mzstatic\.com\/image\/thumb\/[^?#]+\/)600x600(bb\.[a-z]+)$/i;
const APPLE_COVER_WIDTHS = [100, 250, 500, 600] as const;
const CAA_CDN_ORIGIN = "https://caa.aurral.org/release/";
const CAA_RELEASE =
  /^https?:\/\/(?:coverartarchive\.org\/release|imagecache\.lidarr\.audio\/v1\/caa)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d+)(?:-(250|500|1200))?(\.(?:jpg|jpeg|png))(?=[?#]|$)/i;
const CAA_CDN_RELEASE =
  /^https:\/\/caa\.aurral\.org\/release\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d+)(?:-(250|500|1200))?(\.(?:jpg|jpeg|png))(?=[?#]|$)/i;
const CAA_COVER =
  /^(https?:\/\/coverartarchive\.org\/release\/[^/?#]+\/[^/?#]+)-(?:250|500|1200)(\.[a-z]+)$/i;
const LIDARR_COVER =
  /^(https?:\/\/imagecache\.lidarr\.audio\/v1\/caa\/[^/?#]+\/[^/?#]+)-(?:250|500|1200)(\.[a-z]+)$/i;
const COVER_ARCHIVE_WIDTHS = [250, 500, 1200] as const;
const ARTIST_PHOTO =
  /^https?:\/\/r2\.theaudiodb\.com\/images\/media\/artist\/thumb\/[^/?#]+$/i;
const WIKIMEDIA_COMMONS =
  /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2}\/([^/?#]+\.(?:jpe?g|png)))$/i;
const WIKIMEDIA_WIDTHS = [250, 500, 960] as const;

type ImageVariant = { url: string; width: number };

function parseCaaRelease(url: string) {
  const match = CAA_RELEASE.exec(url) ?? CAA_CDN_RELEASE.exec(url);
  const path = match?.[1];
  const ext = match?.[3];
  if (!path || !ext) return null;
  return {
    path: path.toLowerCase(),
    size: match[2] ?? null,
    ext: ext.toLowerCase(),
    fromOrigin: CAA_RELEASE.test(url),
  };
}

function preferredCaa(url: string): string {
  const release = parseCaaRelease(url);
  if (!release?.fromOrigin) return url;
  const suffix = release.size ? `-${release.size}` : "";
  return `${CAA_CDN_ORIGIN}${release.path}${suffix}${release.ext}`;
}

function remoteVariants(url: string): ImageVariant[] {
  if (FANART.test(url)) {
    return [
      { url: url.replace(FANART, "$1/preview/"), width: 200 },
      { url: url.replace(FANART, "$1/bigpreview/"), width: 400 },
      ...(FANART_SQUARE.test(url) ? [{ url, width: 1000 }] : []),
    ];
  }
  const deezer = DEEZER.exec(url);
  if (deezer) {
    return DEEZER_WIDTHS.map((width) => ({
      url: `${deezer[1]}${width}x${width}${deezer[3]}`,
      width,
    }));
  }
  const apple = APPLE_COVER.exec(url);
  if (apple) {
    return APPLE_COVER_WIDTHS.map((width) => ({
      url: `${apple[1]}${width}x${width}${apple[2]}`,
      width,
    }));
  }
  const caaRelease = parseCaaRelease(url);
  if (caaRelease?.size) {
    const base = `${CAA_CDN_ORIGIN}${caaRelease.path}`;
    return COVER_ARCHIVE_WIDTHS.map((width) => ({
      url: `${base}-${width}${caaRelease.ext}`,
      width,
    }));
  }
  const archive = CAA_COVER.exec(url) ?? LIDARR_COVER.exec(url);
  if (archive) {
    return COVER_ARCHIVE_WIDTHS.map((width) => ({
      url: `${archive[1]}-${width}${archive[2]}`,
      width,
    }));
  }
  if (ARTIST_PHOTO.test(url)) {
    return [
      { url: `${url}/small`, width: 240 },
      { url: `${url}/medium`, width: 360 },
      { url, width: 700 },
    ];
  }
  const wikimedia = WIKIMEDIA_COMMONS.exec(url);
  if (wikimedia) {
    return WIKIMEDIA_WIDTHS.map((width) => ({
      url: `${wikimedia[1]}/thumb/${wikimedia[2]}/${width}px-${wikimedia[3]}`,
      width,
    }));
  }
  return [];
}

function appendWidth(url: string, width: number): string {
  if (/[?&]w=\d+/i.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}w=${width}`;
}

/**
 * Returns a sized URL for `pixels` when Aurral or the image host supports
 * smaller widths, otherwise the preferred URL unchanged.
 */
export function sizedImageUrl(url: string, pixels?: number): string {
  if (!pixels || !Number.isFinite(pixels) || pixels <= 0) {
    return preferredCaa(url);
  }
  if (AURRAL_SIZABLE_PATH.test(url)) {
    const width = AURRAL_WIDTHS.find((candidate) => candidate >= pixels);
    return width ? appendWidth(url, width) : url;
  }
  const variants = remoteVariants(url);
  if (variants.length > 0) {
    return (
      variants.find((variant) => variant.width >= pixels)?.url ??
      variants[variants.length - 1].url
    );
  }
  return preferredCaa(url);
}
