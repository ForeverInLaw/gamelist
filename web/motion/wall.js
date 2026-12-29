// Moves the covers of a list marked `data-wall` from where they were to where an update of the page has put them, and
// tells which one is pointed at. It reads places from the page and never decides on an order.
import { EASE_OUT, isCalm } from "./calm.js";
import { fadeAway, sendTo } from "./ghosts.js";

const MOVE = { duration: 400, easing: EASE_OUT };
const APPEAR = { duration: 250, easing: EASE_OUT, fill: "backwards" };
const LONGEST_WAIT = 140;       // ms until the last cover of a new view starts to appear
const LONGEST_FIRST_WAIT = 450; // the same when the page opens

const DWELL = 90;               // ms on a cover before it counts as pointed at: on the way to another one it does not
const LEAVE = 160;              // ms after which none does

const TILE = "[data-wall] > li";
// The copy that hangs on the pointer during a drag is not one of them, nor is a list that something covers.
const walls = () => [...document.querySelectorAll("[data-wall]")].filter((list) => !list.closest("[inert]"));
const tiles = () => walls().flatMap((list) => [...list.children].filter((tile) => !tile.matches(".sortable-drag")));
/** How far down the page a list begins, wherever the page is scrolled to. */
const topOf = (list) => list.getBoundingClientRect().top + scrollY;
const coverOf = (tile) => tile.querySelector("[data-cover]");
const isInSight = ({ top, bottom }) => bottom > 0 && top < innerHeight;

export class Wall {
  /** `onPoint(tile)` hears of each other tile that is pointed at, by mouse or focus, and of none. */
  constructor(root, onPoint) {
    this.onPoint = onPoint;
    this.places = new Map();
    this.tops = new Map();
    this.running = new WeakMap();
    this.shown = new WeakSet();
    this.isFirst = true;
    this.pointed = null;

    root.addEventListener("load", ({ target }) => this.loaded(target), true);
    root.addEventListener("pointerover", ({ target, pointerType }) => {
      const tile = target.closest(TILE);
      if (pointerType === "mouse" && tile !== this.next) this.point(tile, tile ? DWELL : LEAVE);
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
      this.places.set(tile.id, { tile, free: isFree(tile), rect: isInSight(rect) ? rect : undefined });
    }
    const released = this.released && this.places.get(this.released.id);
    if (released) released.rect = this.released.rect;
    this.released = undefined;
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
    // One that is still on the page is only covered.
    if (rect && !tile.isConnected && !tile.hasAttribute("data-motion-away")) fadeAway(tile.querySelector(".cover"), rect);
  }

  loaded(image) {
    const tile = image.closest?.(TILE);
    if (!tile) return;
    // A larger version of an image that is there already just takes its place.
    if (!this.shown.has(image)) image.animate({ opacity: 0, offset: 0 }, APPEAR);
    this.shown.add(image);
  }

  /** After `ms`, unless something else is pointed at by then. */
  point(tile, ms = 0) {
    this.next = tile ?? null;
    clearTimeout(this.pointing);
    const settle = () => {
      if (this.next === this.pointed) return;
      this.pointed = this.next;
      this.onPoint(this.pointed);
    };
    if (ms) this.pointing = setTimeout(settle, ms);
    else settle();
  }
}

const isKnown = ({ dataset }) => "known" in dataset;
/** Whether it shows a game that can be taken; one that is on its way is hidden from screen readers. */
const isFree = (tile) => !isKnown(tile) && !tile.ariaHidden;
