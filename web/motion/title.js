// Sets a name like the title of a film: broken into lines for size, each line opened along the width axis
// of the font until it reaches both edges.
import { EASE_OUT, isCalm } from "./calm.js";

const STOPS = [50, 75, 100, 125, 150]; // percent, the ends are those of the font
const LEADING = 0.86;
const MOST_LINES = 3;

const probe = Object.assign(document.createElement("div"), { className: "motion-probe", ariaHidden: "true" });
const measured = new Map();
/** What each heading was last set for, and its lines. */
const settled = new WeakMap();

/** The width of each word for a font of one pixel, at every stop. New words are measured in one go. */
function measure(words) {
  const fresh = [...new Set(words)].filter((word) => !measured.has(word));
  if (fresh.length === 0) return;
  if (!probe.isConnected) document.body.append(probe);
  probe.replaceChildren(...fresh.flatMap((word) => STOPS.map((stop) => {
    const span = Object.assign(document.createElement("span"), { textContent: word });
    span.style.fontStretch = `${stop}%`;
    return span;
  })));
  const widths = [...probe.children].map((span) => span.getBoundingClientRect().width / 100);
  fresh.forEach((word, i) => measured.set(word, widths.slice(i * STOPS.length, (i + 1) * STOPS.length)));
  probe.replaceChildren();
}

/** The widths of a line of words, spaces included. */
function widthsOf(line) {
  const [pair, one] = [measured.get("n n"), measured.get("n")];
  return STOPS.map((_, stop) => line.reduce((sum, word) => sum + measured.get(word)[stop], 0)
    + (line.length - 1) * (pair[stop] - 2 * one[stop]));
}

const pen = document.createElement("canvas").getContext("2d");
/** The names that a canvas has for the widths of a font, with their percents. */
const CUTS = { "ultra-condensed": 50, "extra-condensed": 62.5, condensed: 75, "semi-condensed": 87.5, normal: 100, "semi-expanded": 112.5, expanded: 125, "extra-expanded": 150 };

/** The empty space before the first letter, for a font of one pixel. Large type looks indented by it. */
function indentOf(text, stretch) {
  pen.font = `750 100px ${getComputedStyle(probe).fontFamily}`;
  pen.fontStretch = Object.keys(CUTS).reduce((best, cut) => (Math.abs(CUTS[cut] - stretch) < Math.abs(CUTS[best] - stretch) ? cut : best));
  return -pen.measureText(text).actualBoundingBoxLeft / 100;
}

function* breaks(words, lines) {
  if (lines === 1) {
    yield [words];
    return;
  }
  for (let i = 1; i <= words.length - lines + 1; i++) {
    for (const rest of breaks(words.slice(i), lines - 1)) yield [words.slice(0, i), ...rest];
  }
}

/** The stretch at which a line with these widths is `wanted` wide. */
function stretchFor(widths, wanted) {
  let i = 0;
  while (i < STOPS.length - 2 && widths[i + 1] < wanted) i++;
  const step = widths[i + 1] - widths[i];
  if (step < 1e-4) return 100; // a script the font does not have
  return Math.max(STOPS[0], Math.min(STOPS.at(-1), STOPS[i] + ((STOPS[i + 1] - STOPS[i]) * (wanted - widths[i])) / step));
}

/** Big letters and full lines win. The narrowest cut is legible, but not pretty. */
function choose(words, width, height) {
  let best;
  for (let count = 1; count <= Math.min(MOST_LINES, words.length); count++) {
    for (const lines of breaks(words, count)) {
      const widths = lines.map(widthsOf);
      const size = Math.min(height / (count * LEADING), ...widths.map(([narrowest]) => width / narrowest));
      const fill = widths.reduce((sum, line) => sum + Math.min(1, (line.at(-1) * size) / width), 0) / count;
      const pinch = widths.reduce((sum, line) => sum + Math.max(0, 72 - stretchFor(line, width / size)) / 22, 0) / count;
      const score = size * Math.sqrt(count) * fill ** 2 * (1 - 0.45 * pinch);
      if (!best || score > best.score) best = { score, size, lines, widths };
    }
  }
  return best;
}

/** A line too short to fill the width at its widest gets larger letters instead, and the others give up height. */
function balance({ size, widths }, width, height) {
  let sizes = widths.map(() => size);
  for (let round = 0; round < 8; round++) {
    sizes = sizes.map((current, i) => {
      if (widths[i].at(-1) * current < width) return Math.min(size * 1.7, width / widths[i].at(-1));
      return Math.min(current, width / widths[i][0]);
    });
    const over = (sizes.reduce((sum, one) => sum + one, 0) * LEADING) / height;
    if (over > 1) sizes = sizes.map((one) => one / over);
  }
  return sizes;
}

/**
 * Fits the text of `heading` into its box, which is as wide as the element and `max-height` high, and returns its lines as
 * `{ element, stretch }`. A heading that fits already keeps them, so that nothing cuts their movement short.
 */
export function setTitle(heading) {
  const { paddingLeft, paddingRight, maxHeight } = getComputedStyle(heading);
  const box = [heading.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight), Number.parseFloat(maxHeight)];
  const before = settled.get(heading);
  if (before?.box.join() === box.join() && before.lines.every(({ element }) => element.isConnected)) return before.lines;
  const lines = setLines(heading, ...box);
  settled.set(heading, { box, lines });
  return lines;
}

/** Opens lines that were just set to their width, like the picture behind them. */
export function openTitle(lines) {
  for (const { element, stretch } of lines) {
    if (isCalm()) element.animate({ opacity: [0, 1] }, { duration: 250, easing: EASE_OUT });
    else element.animate({ fontStretch: ["50%", stretch], opacity: [0, 1, 1] }, { duration: 520, easing: EASE_OUT });
  }
}

function setLines(heading, width, height) {
  const words = heading.textContent.trim().split(/\s+/);
  measure([...words, "n", "n n"]);
  const best = choose(words, width, height);
  const sizes = balance(best, width, height);
  const lines = best.lines.map((line, i) => {
    const element = Object.assign(document.createElement("span"), { textContent: line.join(" ") });
    const size = sizes[i] * 0.99;
    // The widths include the space at both ends, which then goes beyond the edges.
    const bare = width + 2 * size * indentOf(element.textContent, 125);
    const percent = stretchFor(best.widths[i], bare / sizes[i]);
    const stretch = `${percent.toFixed(1)}%`;
    element.dataset.motionLine = "";
    element.style.fontSize = `${size.toFixed(1)}px`;
    element.style.marginInlineStart = `${(-size * indentOf(element.textContent, percent)).toFixed(1)}px`;
    element.style.fontStretch = stretch;
    return { element, stretch };
  });
  heading.style.height = `${sizes.reduce((sum, one) => sum + one, 0) * LEADING}px`;
  heading.replaceChildren(...lines.flatMap(({ element }, i) => (i ? [" ", element] : [element])));
  return lines;
}
