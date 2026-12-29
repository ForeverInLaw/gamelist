// The colours that a cover throws, read from its image.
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

/** A dim yellow looks olive. Lamplight goes to amber instead. The beams in shaders.js do the same. */
function warm(cells, at) {
  const [r, g, b] = cells.subarray(at, at + 3);
  cells[at + 1] = g * (1 - 0.42 * Math.max(0, Math.min(r, g) - b) / (Math.max(r, g) + 1e-4));
}

/** `cells` are 2 by 3 linear colours, `lamp` and `ink` are for text, `slit` is where the beams start, from 0 to 1. */
function measure(pixels) {
  const cells = new Float32Array(18);
  const weights = new Float32Array(6);
  const hues = Array.from({ length: HUES }, () => [0, 0, 0]);
  const columns = Array.from({ length: WIDTH }, () => [0, 0, 0]);
  let chromaSum = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = (y * WIDTH + x) * 4;
      const [r, g, b] = [toLinear[pixels[at]], toLinear[pixels[at + 1]], toLinear[pixels[at + 2]]];
      const [lightness, a, bb] = toOklab(r, g, b);
      const chroma = Math.hypot(a, bb);
      // Vivid and bright pixels speak louder, otherwise every cover averages to mud.
      const weight = 0.02 + chroma * chroma * 14 + lightness * lightness * 0.25;
      const cell = Math.min(2, Math.floor((y * 3) / HEIGHT)) * 2 + Math.floor((x * 2) / WIDTH);
      cells[cell * 3] += r * weight;
      cells[cell * 3 + 1] += g * weight;
      cells[cell * 3 + 2] += b * weight;
      weights[cell] += weight;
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

  for (let i = 0; i < 18; i++) cells[i] /= weights[Math.floor(i / 3)];
  // Dim covers still light the room, and purer than their average, or neighbours mix to grey.
  const lift = (0.75 / (Math.max(...cells) + 0.08)) ** 0.8;
  for (let at = 0; at < 18; at += 3) {
    const bright = luminance(cells[at], cells[at + 1], cells[at + 2]);
    for (let i = at; i < at + 3; i++) cells[i] = Math.max(0, bright + (cells[i] - bright) * 1.6) * lift;
    warm(cells, at);
  }

  // Two neighbouring bins count together, or a colour on their border would lose to a lesser one.
  const strongest = hues.reduce((best, bin, i) => {
    const pair = bin.map((value, j) => value + hues[(i + 1) % HUES][j]);
    return pair[2] > best[2] ? pair : best;
  }, [0, 0, 0]);
  const hue = Math.atan2(strongest[1], strongest[0]);
  const isGrey = strongest[2] === 0 || chromaSum / (WIDTH * HEIGHT) < 0.012;
  const chroma = isGrey ? 0 : Math.hypot(strongest[0], strongest[1]) / strongest[2];

  // The beams start where the cover has most to throw: colour, and bands of light and dark.
  const interest = columns.map(([c, y, yy]) => (3 * c) / HEIGHT + Math.sqrt(Math.max(0, yy / HEIGHT - (y / HEIGHT) ** 2)));
  const inner = interest.slice(3, WIDTH - 3);
  return {
    cells,
    lamp: tone(0.86, Math.min(0.17, chroma * 1.15), hue),
    ink: tone(0.93, Math.min(0.075, chroma * 0.5), hue),
    slit: (inner.indexOf(Math.max(...inner)) + 3.5) / WIDTH,
  };
}

/** White light, for a cover that has no image or does not let the page read it. */
export const NEUTRAL = { cells: new Float32Array(18).fill(0.3), lamp: tone(0.94, 0, 0), ink: tone(0.98, 0, 0), slit: 0.5, picture: null };

const context = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT }).getContext("2d", { willReadFrequently: true });

/** Throws when the image came without leave to read it. */
async function read(image) {
  const small = await createImageBitmap(image, { resizeWidth: WIDTH, resizeHeight: HEIGHT, resizeQuality: "medium" });
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.drawImage(small, 0, 0);
  small.close();
  return { ...measure(context.getImageData(0, 0, WIDTH, HEIGHT).data), picture: image };
}

// Sites that let nobody read their images. Asking each of them once is enough.
const closed = new Set();

/**
 * The image on the page was asked for in the way that always shows it. Reading it takes a second request,
 * with leave, and the site may refuse that one.
 */
async function readForeign(url) {
  const { origin } = new URL(url);
  if (closed.has(origin)) return NEUTRAL;
  const image = Object.assign(new Image(), { crossOrigin: "anonymous", src: url });
  try {
    await image.decode();
    return await read(image);
  } catch {
    closed.add(origin);
    return NEUTRAL;
  }
}

const known = new Map();

/** The palette of a loaded image, if it has been read already. */
export const paletteNow = (image) => known.get(image?.getAttribute("src")) ?? NEUTRAL;

/** Resolves to the palette of a loaded image; never fails. */
export async function paletteOf(image) {
  const key = image.getAttribute("src");
  if (!known.has(key)) {
    const palette = await (image.crossOrigin ? read(image).catch(() => NEUTRAL) : readForeign(image.currentSrc));
    known.set(key, palette);
  }
  return known.get(key);
}
