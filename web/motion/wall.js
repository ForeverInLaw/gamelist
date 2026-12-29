// Moves the covers of a list marked `data-wall` from where they were to where an update of the page has put them, and
// reports which of them give light. It reads places from the page and never decides on an order.
import { EASE_OUT, isCalm } from "./calm.js";
import { fadeAway, sendTo } from "./ghosts.js";
import { NEUTRAL, paletteNow, paletteOf } from "./palette.js";
import { Spring } from "./spring.js";

const MOVE = { duration: 400, easing: EASE_OUT };
const APPEAR = { duration: 250, easing: EASE_OUT, fill: "backwards" };
const LONGEST_WAIT = 140;       // ms until the last cover of a new view starts to appear
const LONGEST_FIRST_WAIT = 450; // the same when the page opens

const TILE = "[data-wall] > li";
// The copy that hangs on the pointer during a drag is not one of them, nor is a list that something covers.
const walls = () => [...document.querySelectorAll("[data-wall]")].filter((list) => !list.closest("[inert]"));
const tiles = () => walls().flatMap((list) => [...list.children].filter((tile) => !tile.matches(".sortable-drag")));
/** How far down the page a list begins, wherever the page is scrolled to. */
const topOf = (list) => list.getBoundingClientRect().top + scrollY;
const coverOf = (tile) => tile.querySelector("[data-cover]");
const isInSight = ({ top, bottom }) => bottom > 0 && top < innerHeight;

export class Wall {
  constructor(root) {
    this.places = new Map();
    this.tops = new Map();
    this.running = new WeakMap();
    this.lamps = new Map();
    this.shown = new WeakSet();
    this.isFirst = true;
    this.sight = new IntersectionObserver((entries) => entries.forEach((entry) => this.see(entry)), { rootMargin: "160px 0px" });

    root.addEventListener("load", ({ target }) => this.loaded(target), true);
    root.addEventListener("pointerover", ({ target, pointerType }) => {
      if (pointerType === "mouse") this.point(target.closest(TILE));
    });
    root.addEventListener("pointerleave", () => this.point(null));
    root.addEventListener("focusin", ({ target }) => target.matches(":focus-visible") && this.point(target.closest(TILE)));
    for (const type of ["pointerup", "touchend"]) document.addEventListener(type, () => this.letGo(), true);
    root.addEventListener("focusout", ({ relatedTarget }) => relatedTarget || this.point(null));
  }

  /** Where a tile's cover was when the update began, if it was in sight. */
  placeOf(id) { return this.places.get(id)?.rect; }

  before() {
    this.places.clear();
    this.tops = new Map(walls().map((list) => [list, topOf(list)]));
    for (const tile of tiles()) {
      // As it is on the screen, in the middle of a movement too.
      const rect = coverOf(tile).getBoundingClientRect();
      this.places.set(tile.id, { tile, look: lookOf(tile), free: isFree(tile), rect: isInSight(rect) ? rect : undefined });
    }
    const released = this.released && this.places.get(this.released.id);
    if (released) released.rect = this.released.rect;
    this.released = undefined;
  }

  watch(tiles) {
    for (const tile of tiles) this.sight.observe(tile);
  }

  /** A tile that was dragged goes to its place from where the pointer has left it. */
  letGo() {
    const copy = document.querySelector(".sortable-drag");
    if (!copy) return;
    const { id } = copy;
    const rect = coverOf(copy).getBoundingClientRect();
    this.released = { id, rect };
    // By then the page has followed, if there was anything to follow.
    setTimeout(() => {
      const tile = this.released && document.getElementById(id);
      this.released = undefined;
      if (tile) this.move(tile, rect, coverOf(tile).getBoundingClientRect());
    });
  }

  /**
   * `covered` means that the wall is not to be seen now. `landing` is `{ id, rect, image }` for a cover that
   * comes back from its card.
   */
  after({ covered, landing }) {
    const now = tiles();
    for (const tile of now) this.running.get(tile)?.cancel();
    const rects = now.map((tile) => coverOf(tile).getBoundingClientRect());
    const origin = rects[0];
    const shifts = new Map(walls().map((list) => {
      const top = topOf(list);
      return [list, top - (this.tops.get(list) ?? top)];
    }));
    const taken = [];
    now.forEach((tile, i) => {
      const before = this.places.get(tile.id);
      this.places.delete(tile.id);
      if (!before) this.watch([tile]);
      else if (before.look !== lookOf(tile)) this.flash(tile);
      if (before?.free && isKnown(tile) && isInSight(rects[i])) taken.push([coverOf(tile).querySelector(".cover"), rects[i]]);
      if (covered) return;
      if (landing?.id === tile.id) this.land(tile, landing, rects[i]);
      else this.place(tile, before, rects[i], origin, shifts.get(tile.parentElement));
    });
    sendTo(document.querySelector("[data-target]"), taken);
    for (const [, { tile, rect }] of this.places) this.drop(tile, covered ? undefined : rect);
    this.places.clear();
    if (now.length > 0) this.isFirst = false;
    if (this.pointed && (!this.pointed.isConnected || this.pointed.closest("[inert]"))) this.point(null);
    this.light.wake(MOVE.duration);
  }

  /** `shift` is how far the whole list has gone down. The covers go with it at once, as the text around them does. */
  place(tile, before, to, origin, shift) {
    if (before?.rect) {
      this.move(tile, new DOMRect(before.rect.x, before.rect.y + shift, before.rect.width, before.rect.height), to);
    } else if (isInSight(to)) {
      const distance = Math.hypot(to.left - origin.left, to.top - origin.top);
      const delay = this.isFirst ? Math.min(LONGEST_FIRST_WAIT, distance * 0.3) : Math.min(LONGEST_WAIT, distance * 0.1);
      const frames = isCalm() || this.isFirst ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["scale(0.96)", "none"] };
      this.play(tile, frames, { ...APPEAR, delay: isCalm() ? 0 : delay });
    }
  }

  move(tile, from, to) {
    const [dx, dy, scale] = [from.left - to.left, from.top - to.top, from.width / to.width];
    if (Math.abs(dx) + Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.005) return undefined;
    if (isCalm()) return this.play(tile, { opacity: [0.3, 1] }, APPEAR);
    return this.play(tile, { transform: [`translate(${dx}px, ${dy}px) scale(${scale})`, "none"] }, MOVE);
  }

  /** The large image of the card stays on the cover until it is down: the small one would show its pixels. */
  land(tile, { rect, image }, to) {
    const cover = coverOf(tile);
    if (image && !isCalm()) {
      image.className = "motion-over";
      cover.append(image);
    }
    tile.setAttribute("data-motion-flying", "");
    const down = () => {
      image?.remove();
      tile.removeAttribute("data-motion-flying");
    };
    const flight = this.move(tile, rect, to);
    if (!flight) down();
    else flight.finished.then(down, down);
  }

  play(tile, frames, timing) {
    const animation = coverOf(tile).animate(frames, timing);
    this.running.set(tile, animation);
    return animation;
  }

  drop(tile, rect) {
    this.sight.unobserve(tile);
    this.lamps.delete(tile);
    this.isTinted = false;
    // One that is still on the page is only covered.
    if (rect && !tile.isConnected && !tile.hasAttribute("data-motion-away")) fadeAway(tile.querySelector(".cover"), rect);
  }

  /* Light */

  see({ target: tile, isIntersecting }) {
    if (isIntersecting && tile.isConnected) {
      this.lamps.set(tile, { gain: new Spring(0, 0.5), palette: NEUTRAL });
      this.read(tile);
    } else {
      this.lamps.delete(tile);
      this.isTinted = false;
    }
    this.light.wake();
  }

  loaded(image) {
    const tile = image.closest?.(TILE);
    if (!tile) return;
    // A larger version of an image that is there already just takes its place.
    if (!this.shown.has(image)) image.animate({ opacity: 0, offset: 0 }, APPEAR);
    this.shown.add(image);
    this.read(tile);
  }

  async read(tile) {
    const image = tile.querySelector("img");
    if (image && !image.naturalWidth) return;
    const palette = image ? await paletteOf(image) : NEUTRAL;
    const lamp = this.lamps.get(tile);
    if (!lamp) return;
    lamp.palette = palette;
    lamp.gain.to(shineOf(tile));
    if (tile === this.pointed) this.point(tile, true);
    this.isTinted = false;
    this.light.wake();
  }

  /** The covers in sight as the light needs them. */
  lampsAt(dt) {
    if (!this.isTinted) this.tint();
    let moving = false;
    const lamps = [];
    for (const [tile, { gain, palette }] of this.lamps) {
      if (gain.step(dt)) moving = true;
      if (gain.value > 0) lamps.push({ rect: coverOf(tile).getBoundingClientRect(), cells: palette.cells, gain: gain.value });
    }
    for (const lamp of document.querySelectorAll("[data-lamp]")) lamps.push({ rect: lamp.getBoundingClientRect(), cells: NEUTRAL.cells, gain: 1 });
    return { lamps, moving };
  }

  /** Something about this game has changed. */
  flash(tile) {
    const lamp = this.lamps.get(tile);
    if (!lamp) return;
    lamp.gain.to(shineOf(tile));
    if (!isCalm()) lamp.gain.speed += 14;
  }

  /** The bar takes the light of the largest cover in sight. */
  tint() {
    this.isTinted = true;
    let largest;
    for (const [tile, lamp] of this.lamps) {
      const size = tile.offsetWidth;
      if (lamp.palette !== NEUTRAL && size > (largest?.size ?? 0)) largest = { size, lamp };
    }
    document.getElementById("bar")?.style.setProperty("--lamp", (largest?.lamp.palette ?? NEUTRAL).lamp);
  }

  /** Lights one tile and leaves the others in the shade; null lights them all again. */
  point(tile, again = false) {
    const next = tile ?? null;
    if (next === this.pointed && !again) return;
    this.pointed?.removeAttribute("data-motion-lit");
    this.pointed?.parentElement?.removeAttribute("data-motion-shade");
    this.pointed = next;
    next?.parentElement.setAttribute("data-motion-shade", "");
    if (!next) {
      this.light.unpoint();
      return;
    }
    const palette = paletteNow(next.querySelector("img"));
    next.setAttribute("data-motion-lit", "");
    next.style.setProperty("--lamp", palette.lamp);
    next.style.setProperty("--ink", palette.ink);
    this.light.point(() => coverOf(next).getBoundingClientRect(), palette);
  }
}

/** What the page says about a game with attributes; the text does not count. */
const lookOf = ({ dataset }) => `${dataset.status} ${dataset.size} ${"known" in dataset}`;
const isKnown = ({ dataset }) => "known" in dataset;
/** Whether it shows a game that can be taken; one that is on its way is hidden from screen readers. */
const isFree = (tile) => !isKnown(tile) && !tile.ariaHidden;
/** How brightly a cover lights the wall is a matter of style. */
const shineOf = (tile) => Number(getComputedStyle(tile).getPropertyValue("--shine")) || 0;
