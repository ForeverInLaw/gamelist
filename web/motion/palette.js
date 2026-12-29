// The colours of a picture for the text around it.
const WIDTH = 24;
const HEIGHT = 32;
const HUES = 24;

const toLinear = Float32Array.from({ length: 256 }, (_, byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const toByte = (c) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function toOklab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklch(lightness, chroma, hue) {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The lightness is given and the chroma yields until the colour exists, so contrast never depends on the cover. */
function tone(lightness, chroma, hue) {
  for (let c = chroma; ; c -= 0.004) {
    const rgb = fromOklch(lightness, Math.max(0, c), hue);
    if (c <= 0 || rgb.every((channel) => channel > -0.0005 && channel < 1.0005)) {
      return `rgb(${rgb.map((channel) => toByte(Math.min(1, Math.max(0, channel)))).join(" ")})`;
    }
  }
}

/** `lamp` and `ink` are for text, `slit` is where the streaks of the projection start, from 0 to 1. */
function measure(pixels) {
  const hues = Array.from({ length: HUES }, () => [0, 0, 0]);
  const columns = Array.from({ length: WIDTH }, () => [0, 0, 0]);
  let chromaSum = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = (y * WIDTH + x) * 4;
      const [r, g, b] = [toLinear[pixels[at]], toLinear[pixels[at + 1]], toLinear[pixels[at + 2]]];
      const [lightness, a, bb] = toOklab(r, g, b);
      const chroma = Math.hypot(a, bb);
      const hue = hues[Math.floor((Math.atan2(bb, a) / Math.PI + 1) * (HUES / 2)) % HUES];
      const share = chroma * chroma * lightness;
      hue[0] += a * share;
      hue[1] += bb * share;
      hue[2] += share;
      const bright = luminance(r, g, b);
      columns[x][0] += chroma;
      columns[x][1] += bright;
      columns[x][2] += bright * bright;
      chromaSum += chroma;
    }
  }

  // Two neighbouring bins count together, or a colour on their border would lose to a lesser one.
  const strongest = hues.reduce((best, bin, i) => {
    const pair = bin.map((value, j) => value + hues[(i + 1) % HUES][j]);
    return pair[2] > best[2] ? pair : best;
  }, [0, 0, 0]);
  const hue = Math.atan2(strongest[1], strongest[0]);
  const isGrey = strongest[2] === 0 || chromaSum / (WIDTH * HEIGHT) < 0.012;
  const chroma = isGrey ? 0 : Math.hypot(strongest[0], strongest[1]) / strongest[2];

  // The streaks start where the picture has most to throw: colour, and bands of light and dark.
  const interest = columns.map(([c, y, yy]) => (3 * c) / HEIGHT + Math.sqrt(Math.max(0, yy / HEIGHT - (y / HEIGHT) ** 2)));
  const inner = interest.slice(3, WIDTH - 3);
  return {
    lamp: tone(0.86, Math.min(0.17, chroma * 1.15), hue),
    ink: tone(0.93, Math.min(0.075, chroma * 0.5), hue),
    slit: (inner.indexOf(Math.max(...inner)) + 3.5) / WIDTH,
  };
}

/** White light, for a game without a readable image. */
export const NEUTRAL = { lamp: tone(0.94, 0, 0), ink: tone(0.98, 0, 0), slit: 0.5 };

const context = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT }).getContext("2d", { willReadFrequently: true });

/** The palette of a bitmap. */
export function paletteOf(bitmap) {
  context.drawImage(bitmap, 0, 0, WIDTH, HEIGHT);
  return measure(context.getImageData(0, 0, WIDTH, HEIGHT).data);
}
