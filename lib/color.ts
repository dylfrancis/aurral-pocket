/** Color math shared by the themes and the cover tints, after Aurral's `themeColor.ts`. */
export type HexColor = `#${string}`;
export type Triple = readonly [number, number, number];
type Oklch = { l: number; c: number; h: number };

/** Halvings per search, far finer than an 8-bit channel. */
const SEARCH_STEPS = 24;

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/** One channel, 0 to 255, as the two digits hex writes it in. */
function hexPair(channel: number): string {
  return channel.toString(16).padStart(2, "0");
}

/**
 * The value nearest `near` that `holds`, searching toward `far`, which is taken
 * to hold without asking.
 */
export function bisect(
  near: number,
  far: number,
  holds: (value: number) => boolean,
): number {
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const mid = (near + far) / 2;
    if (holds(mid)) far = mid;
    else near = mid;
  }
  return far;
}

function each([a, b, c]: Triple, map: (value: number) => number): Triple {
  return [map(a), map(b), map(c)];
}

/** #rgb or #rrggbb, with or without the #, as #rrggbb. Null for anything else. */
export function normalizeHex(value: unknown): HexColor | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "").toLowerCase();
  if (/^[\da-f]{3}$/.test(hex)) {
    return `#${[...hex].map((digit) => digit + digit).join("")}`;
  }
  return /^[\da-f]{6}$/.test(hex) ? `#${hex}` : null;
}

/** The three channels of #rrggbb, 0 to 255. Any alpha after them is ignored. */
export function hexChannels(hex: string): Triple {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

function toLinear(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function fromLinear(channel: number): number {
  return channel <= 0.0031308
    ? channel * 12.92
    : 1.055 * channel ** (1 / 2.4) - 0.055;
}

export function hexToLinear(hex: string): Triple {
  return each(hexChannels(hex), (channel) => toLinear(channel / 255));
}

/** Out-of-range channels are clipped. `round` picks the direction of the last step. */
export function linearToHex(
  linear: Triple,
  round: (channel: number) => number = Math.round,
): HexColor {
  return `#${each(linear, (c) => round(clamp(fromLinear(clamp(c))) * 255))
    .map(hexPair)
    .join("")}`;
}

// Björn Ottosson's OKLab, to and from linear sRGB.
function linearToOklab([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear([lightness, a, b]: Triple): Triple {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function hexToOklch(hex: string): Oklch {
  const [l, a, b] = linearToOklab(hexToLinear(hex));
  const c = Math.hypot(a, b);
  const degrees = (Math.atan2(b, a) * 180) / Math.PI;
  return { l, c, h: c < 1e-4 ? 0 : (degrees + 360) % 360 };
}

function isInGamut(linear: Triple): boolean {
  return linear.every((channel) => channel >= -1e-4 && channel <= 1 + 1e-4);
}

/** The color as linear sRGB, with its chroma cut until sRGB can show it. */
export function oklchToLinear({ l, c, h }: Oklch): Triple {
  const radians = (h * Math.PI) / 180;
  const at = (chroma: number) =>
    oklabToLinear([
      clamp(l),
      chroma * Math.cos(radians),
      chroma * Math.sin(radians),
    ]);
  const fits = (chroma: number) => isInGamut(at(chroma));
  return each(at(fits(c) ? c : bisect(c, 0, fits)), (channel) =>
    clamp(channel),
  );
}

export function oklchToHex(color: Oklch): HexColor {
  return linearToHex(oklchToLinear(color));
}

export function linearLuminance([r, g, b]: Triple): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first: string, second: string): number {
  const a = linearLuminance(hexToLinear(first));
  const b = linearLuminance(hexToLinear(second));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function isDarkColor(hex: string): boolean {
  return hexToOklch(hex).l < 0.6;
}

/** `amount` of the way from one color to the other, through OKLab. */
export function mixColors(from: string, to: string, amount: number): HexColor {
  const [al, aa, ab] = linearToOklab(hexToLinear(from));
  const [bl, ba, bb] = linearToOklab(hexToLinear(to));
  const mix = (a: number, b: number) => a + (b - a) * amount;
  return linearToHex(oklabToLinear([mix(al, bl), mix(aa, ba), mix(ab, bb)]));
}

/** What `alpha` of a color looks like over a background, as the screen blends it. */
export function overlay(
  hex: string,
  alpha: number,
  background: string,
): HexColor {
  const under = hexChannels(background);
  return `#${hexChannels(hex)
    .map((channel, at) =>
      hexPair(Math.round(under[at] + (channel - under[at]) * alpha)),
    )
    .join("")}`;
}

export function withAlpha(hex: HexColor, alpha: number): HexColor {
  return `${hex}${hexPair(Math.round(clamp(alpha) * 255))}`;
}

/**
 * The lightness nearest `near` that holds `target` against `background`,
 * searching toward `far`. `far` itself when nothing on the way does.
 */
function lightnessAtContrast(
  color: Omit<Oklch, "l">,
  background: string,
  target: number,
  near: number,
  far: number,
): number {
  const holds = (l: number) =>
    contrastRatio(oklchToHex({ ...color, l }), background) >= target;
  return holds(far) ? bisect(near, far, holds) : far;
}

/** The color itself when it already holds `target`, or else lightened or darkened until it does. */
export function adjustForContrast(
  hex: HexColor,
  background: string,
  target: number,
): HexColor {
  if (contrastRatio(hex, background) >= target) return hex;
  const color = hexToOklch(hex);
  const towardLight =
    contrastRatio("#ffffff", background) >=
    contrastRatio("#000000", background);
  const l = lightnessAtContrast(
    color,
    background,
    target,
    color.l,
    towardLight ? 1 : 0,
  );
  return oklchToHex({ ...color, l });
}

/** A color of this hue and chroma, at `target` against `background`. */
export function colorAtContrast(
  color: Omit<Oklch, "l">,
  background: string,
  target: number,
  towardLight: boolean,
): HexColor {
  const l = lightnessAtContrast(
    color,
    background,
    target,
    hexToOklch(background).l,
    towardLight ? 1 : 0,
  );
  return oklchToHex({ ...color, l });
}

/** Hue 0 to 360, saturation and value 0 to 1. */
export type Hsv = { h: number; s: number; v: number };

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = hexChannels(hex).map((channel) => channel / 255);
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  if (range === 0) return { h: 0, s: 0, v };
  const sixth =
    v === r
      ? (g - b) / range
      : v === g
        ? (b - r) / range + 2
        : (r - g) / range + 4;
  return { h: (sixth * 60 + 360) % 360, s: range / v, v };
}

export function hsvToHex({ h, s, v }: Hsv): HexColor {
  const channel = (offset: number) => {
    const at = (offset + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(at, 4 - at, 1));
    return hexPair(Math.round(value * 255));
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}
