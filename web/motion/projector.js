// The picture behind the page: the art of one game over the whole window, and the change from one to the next.
import { EASE_OUT, isCalm } from "./calm.js";
import { NEUTRAL, paletteOf } from "./palette.js";
import { PROJECTION } from "./shaders.js";
import { Spring } from "./spring.js";
import { Surface } from "./surface.js";

const LONGEST_FRAME = 0.034; // seconds
const MOST_DETAIL = 1.5;     // canvas pixels in a CSS pixel
const KEPT = 8;              // pictures that stay in memory
const LONGEST_WAIT = 15_000; // ms
const DRAWN_OUT = 0.6;       // how far the old picture must be gone before the new one comes

const layer = Object.assign(document.createElement("div"), { id: "motion-stage", className: "motion-layer", ariaHidden: "true" });

const loaded = new Map();
const detail = () => Math.min(devicePixelRatio, MOST_DETAIL);

/**
 * Resolves to `{ url, image, palette }`, or to nothing if there is no such picture. Never fails. The picture is fetched and
 * not taken from an `img`, because only this way the browser unpacks it beside the page: a large one takes it 200 ms.
 */
function load(url) {
  const known = loaded.get(url);
  loaded.delete(url);
  const slide = known ?? unpack(url).catch(() => {
    loaded.delete(url);
    return undefined;
  });
  loaded.set(url, slide);
  if (loaded.size > KEPT) loaded.delete(loaded.keys().next().value);
  return slide;
}

async function unpack(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(LONGEST_WAIT) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const file = await response.blob();
  const whole = await createImageBitmap(file);
  // Pixels that the window has no place for would only take longer to get to the graphics card.
  const height = Math.ceil(innerHeight * detail());
  const image = whole.height > height * 1.1 && whole.width > innerWidth * detail() * 1.1
    ? await createImageBitmap(file, { resizeHeight: height, resizeQuality: "medium" })
    : whole;
  return { url, image, palette: paletteOf(whole) };
}

export class Projector {
  constructor() {
    this.slot = 0;
    this.slides = [undefined, undefined];
    this.blend = new Spring(0, 0.3);
    this.smear = new Spring(1, 0.9);
    this.veil = new Spring(0, 0.25);
    this.pan = [new Spring(0, 1.1), new Spring(0, 1.1)];
    document.body.prepend(layer);
    try {
      const surface = new Surface(PROJECTION, detail(), () => this.restore());
      if (surface.gl) {
        this.surface = surface;
        layer.append(surface.canvas);
      }
    } catch (error) {
      console.error(error);
    }
    addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
      if (pointerType !== "mouse" || isCalm()) return;
      this.pan[0].to(clientX / innerWidth - 0.5);
      this.pan[1].to(clientY / innerHeight - 0.5);
      this.wake();
    }, { passive: true });
  }

  /** `picture` is `{ art, poster }`, the addresses of a wide and an upright image, or nothing. The wide one is without a name. */
  async show(picture) {
    const url = picture?.art ?? picture?.poster ?? "";
    this.picture = picture;
    if (url === this.wanted) return;
    this.wanted = url;
    this.next = undefined;
    if (!isCalm() && this.slides[this.slot]) this.smear.to(1, 0.5);
    this.wake();
    const slide = url ? await load(url) : undefined;
    if (this.wanted !== url) return;
    // What a slide is when there is nothing to show.
    this.next = slide ?? { palette: NEUTRAL };
    this.wake();
  }

  /** Loads a picture that will be shown soon. */
  prepare(picture) { load(picture?.art ?? picture?.poster ?? ""); }

  /** Only the light of a picture that the page has already, for the time between two others. */
  flash(image) {
    this.wanted = undefined;
    this.next = undefined;
    this.smear.to(1, 0.25);
    if (image?.naturalWidth && image.crossOrigin) this.insert({ image }, 0.12);
    this.wake();
  }

  /** From 0, where the picture is what the page is about, to 1, where text lies on it. */
  cover(share) {
    if (share === this.veil.target) return;
    this.veil.to(share);
    this.wake();
  }

  resize() {
    this.surface?.fit();
    this.show(this.picture);
    this.wake();
  }

  restore() {
    this.slides.forEach((slide, slot) => this.surface.picture(slot, slide?.image));
    this.wake();
  }

  /** Puts a slide in place of the one there is. */
  insert(slide, seconds) {
    this.slot = 1 - this.slot;
    this.slides[this.slot] = slide;
    if (slide.palette) {
      const { style } = document.documentElement;
      style.setProperty("--lamp", slide.palette.lamp);
      style.setProperty("--ink", slide.palette.ink);
    }
    if (!this.surface) {
      this.crossfade(slide.url);
      return;
    }
    this.surface.picture(this.slot, slide.image);
    this.blend.to(this.slot, seconds);
  }

  /** Without a graphics card the pictures only fade over each other. */
  crossfade(url) {
    const old = [...layer.children];
    if (url) {
      const come = Object.assign(new Image(), { alt: "", src: url });
      layer.append(come);
      come.animate({ opacity: [0, 1] }, { duration: 400, easing: EASE_OUT });
    }
    for (const element of old) {
      element.animate({ opacity: [getComputedStyle(element).opacity, 0] }, { duration: 400, easing: EASE_OUT, fill: "forwards" })
        .onfinish = () => element.remove();
    }
  }

  wake() {
    if (this.frame) return;
    this.last ??= performance.now();
    this.frame = requestAnimationFrame((time) => this.draw(time));
  }

  draw(time) {
    this.frame = 0;
    const dt = Math.min(LONGEST_FRAME, Math.max(0.001, (time - this.last) / 1000));
    this.last = time;
    const isReady = isCalm() || !this.surface || !this.slides[this.slot] || this.smear.value > DRAWN_OUT;
    if (this.next && isReady) {
      if (isCalm()) this.smear.set(0);
      this.insert(this.next, 0.3);
      this.next = undefined;
      this.smear.to(0, 1);
    }
    const springs = [this.blend, this.smear, this.veil, ...this.pan];
    const isMoving = springs.map((spring) => spring.step(dt)).some(Boolean);
    layer.style.setProperty("--veil", this.veil.value.toFixed(3));
    this.surface?.draw({
      ratios: this.slides.map((slide) => ratioOf(slide?.image)),
      slits: this.slides.map((slide) => slide?.palette?.slit ?? 0.5),
      blend: this.blend.value,
      smear: Math.min(1, Math.max(this.smear.value, isCalm() ? 0 : this.veil.value * 0.94)),
      veil: this.veil.value,
      pan: this.pan.map(({ value }) => value),
    });
    // The clock stands while nothing moves.
    if (isMoving || this.next) this.wake();
    else this.last = undefined;
  }
}

/** Of a bitmap or an `img`. */
const ratioOf = (image) => (image ? (image.naturalWidth ?? image.width) / (image.naturalHeight ?? image.height) : 1.6);
