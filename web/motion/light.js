// Three canvases of light: the wall behind the covers, the shade over them while one is pointed at, and the
// beams of the open cover. All of it follows what is on the page now, so there is nothing to keep in step.
import { isCalm } from "./calm.js";
import { Glow } from "./glow.js";
import { NEUTRAL } from "./palette.js";
import { BEAM, ROOM, SHADE } from "./shaders.js";
import { Spring } from "./spring.js";
import { Surface } from "./surface.js";

const LONGEST_FRAME = 0.034; // seconds
const MOST_DETAIL = 1.5;     // canvas pixels in a CSS pixel; light has no sharp edges

export class Light {
  /** `lampsAt(dt)` returns `{ lamps, moving }`: the covers in sight, after `dt` more seconds. */
  constructor(lampsAt) {
    this.lampsAt = lampsAt;
    this.works = false;
    try {
      this.build();
    } catch (error) {
      console.error(error);
    }
  }

  build() {
    this.glow = new Glow();
    this.room = new Surface("motion-room", ROOM, 1);
    if (!this.room.gl) return;
    this.shade = new Surface("motion-shade", SHADE, 0.25);
    this.beam = new Surface("motion-beam", BEAM, Math.min(devicePixelRatio, MOST_DETAIL));
    this.dark = new Spring(0, 0.28);
    this.cast = new Spring(0, 0.3);
    this.reach = new Spring(0, 0.7);
    this.slit = new Spring(0.5, 0.5);
    this.power = new Spring(1, 0.3);
    document.body.prepend(this.room.canvas);
    document.body.append(this.shade.canvas, this.beam.canvas);
    this.beam.canvas.addEventListener("webglcontextlost", () => this.announce(false));
    this.beam.canvas.addEventListener("webglcontextrestored", () => this.announce(true));
    this.glow.fit();
    this.works = true;
    this.announce(true);
    this.wake();
  }

  /** The card is see-through only where there is light under it. */
  announce(works) { document.documentElement.toggleAttribute("data-motion-light", works); }

  resize() {
    if (!this.works) return;
    for (const surface of [this.room, this.shade, this.beam]) surface.fit();
    this.glow.fit();
    this.wake();
  }

  /** Draws now, and for as long as something moves; `ms` is for movement that only the page knows of. */
  wake(ms = 0) {
    if (!this.works) return;
    const now = performance.now();
    this.until = Math.max(this.until ?? 0, now + ms);
    if (this.frame) return;
    this.last ??= now;
    if (now - this.last > 60) this.last = now - 8;
    this.frame = requestAnimationFrame((time) => this.draw(time));
  }

  /** Leaves one cover as the only lamp. `rectNow()` says where it is. */
  point(rectNow, palette) {
    if (!this.works) return;
    this.pointed = { rectNow, palette };
    this.dark.to(1, 0.28);
    this.wake();
  }

  unpoint() {
    if (!this.works) return;
    this.dark.to(0, 0.4);
    this.wake();
  }

  /** Throws the light of the open cover. */
  open(rectNow, palette, upright) {
    if (!this.works) return;
    this.opened = { rectNow, upright, slit: palette.slit };
    this.beam.texture(palette.picture ?? WHITE);
    this.slit.to(palette.slit);
    this.cast.to(1, 0.3);
    if (isCalm()) this.reach.set(1);
    else this.reach.to(1, 0.7);
    this.wake();
  }

  close(rectNow) {
    if (!this.works || !this.opened) return;
    this.opened.rectNow = rectNow;
    this.cast.to(0, 0.34);
    if (!isCalm()) this.reach.to(0, 0.34);
    this.wake();
  }

  /** Moves the slit; `by` goes from -0.5 to 0.5. */
  scan(by) {
    if (!this.works || !this.opened || isCalm()) return;
    this.slit.to(Math.min(0.94, Math.max(0.06, this.opened.slit + by * 0.55)));
    this.wake();
  }

  /** A flash of the beams, in answer to a choice in the card. */
  flash() {
    if (!this.works || isCalm()) return;
    this.power.speed += 9;
    this.wake();
  }

  draw(time) {
    this.frame = 0;
    const dt = Math.min(LONGEST_FRAME, Math.max(0, time - this.last) / 1000);
    this.last = time;
    let moving = time < this.until;

    const beaming = [this.cast, this.reach, this.slit, this.power].map((spring) => spring.step(dt)).some(Boolean);
    if (this.opened) this.drawBeam();
    // Under the beams the wall is not to be seen.
    if (this.cast.value < 0.995) {
      const { lamps, moving: changing } = this.lampsAt(dt);
      const fading = this.dark.step(dt);
      this.room.texture(this.glow.render(lamps));
      this.room.draw({ scroll: scrollY });
      this.drawShade();
      moving ||= changing || fading;
    }
    if (moving || beaming) this.wake();
  }

  drawShade() {
    const visible = this.pointed && this.dark.value > 0;
    this.shade.show(visible);
    if (!visible) return;
    this.shade.draw({ rect: asList(this.pointed.rectNow()), cells: this.pointed.palette.cells, dark: this.dark.value });
  }

  drawBeam() {
    const visible = this.cast.value > 0;
    this.beam.show(visible);
    if (!visible) {
      if (this.cast.target === 0) this.opened = undefined;
      return;
    }
    const { rectNow, upright } = this.opened;
    this.beam.draw({
      rect: asList(rectNow()), upright: upright ? 1 : 0, reach: this.reach.value * 1.4,
      slit: this.slit.value, strength: Math.min(1, this.cast.value), power: Math.max(0, this.power.value),
    });
  }
}

const asList = ({ left, top, width, height }) => [left, top, width, height];

const byte = (value) => Math.round(255 * value ** (1 / 2.2));
/** What a cover without a readable image throws: plain white light. */
const WHITE = {
  width: 2,
  height: 3,
  data: Uint8Array.from({ length: 24 }, (_, i) => (i % 4 === 3 ? 255 : byte(NEUTRAL.cells[Math.floor(i / 4) * 3 + (i % 4)]))),
};
