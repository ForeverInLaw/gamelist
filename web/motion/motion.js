// Everything that moves or shines. It watches the page and knows nothing of games, orders or filters: what it
// needs is in the DOM, as `[data-wall] > li`, `[data-art]`, `[data-poster]`, `[data-known]`, `[data-target]`, `[data-cover]`,
// `dialog[data-from]`, `[data-title]`, `[data-spin]`, `[data-number]`, `[data-swap]`, `[data-busy]`, `#stage` and `#toast`. What it adds itself is in attributes that start with `data-motion` and in `style`.
import { EASE_OUT } from "./calm.js";
import { Card } from "./card.js";
import { changeNumber, numberIn } from "./number.js";
import { Projector } from "./projector.js";
import { Stage } from "./stage.js";
import { Wall } from "./wall.js";

export { EASE_OUT, isCalm } from "./calm.js";

const QUIET_AFTER = 3200; // ms that a message stays if there is nothing to do about it

export class Motion {
  constructor(root) {
    this.root = root;
    this.projector = new Projector();
    this.stage = new Stage(root, this.projector);
    this.wall = new Wall(root, (tile) => this.stage.point(tile));
    this.card = new Card(root);
    this.numbers = new Map();
    this.texts = new WeakMap();
    this.measureScrollbar();
    addEventListener("resize", () => {
      this.measureScrollbar();
      this.projector.resize();
      this.stage.resize();
      this.card.resize();
    });
    // A dialog scrolls too, and its scrolling does not bubble.
    addEventListener("scroll", () => this.scrolled(), { capture: true, passive: true });
  }

  /** The page keeps its width while a dialog hides the scrollbar. */
  measureScrollbar() {
    if (this.card.dialog) return;
    const { documentElement: page } = document;
    page.style.setProperty("--scrollbar", `${innerWidth - page.clientWidth}px`);
  }

  /** Whether an attribute is none of the client's business when the page is updated. */
  owns(name) { return name === "style" || name.startsWith("data-motion"); }

  /** Whether `element` already says what `next` does, in lines that were set here. */
  holds(element, next) { return Boolean(element.matches?.("[data-title]")) && element.textContent === next.textContent; }

  /**
   * Runs `change`, which updates the page, opens dialogs and moves the focus, and then plays the way from
   * the old page to the new one. The page is final at once: nothing waits for the movement.
   */
  follow(change) {
    this.attempt(() => {
      this.wall.before();
      this.card.before();
    });
    change();
    this.attempt(() => this.after());
  }

  /** The page is whole without any of this, so a failure here must not reach it. */
  attempt(work) {
    try {
      work();
    } catch (error) {
      console.error(error);
    }
  }

  after() {
    const landing = this.card.after((id) => this.wall.placeOf(id));
    this.wall.after({ covered: Boolean(this.card.dialog), landing });
    this.stage.after(this.card.dialog);
    this.scrolled();
    for (const number of this.root.querySelectorAll("[data-number]")) {
      const now = numberIn(number);
      if (this.numbers.has(number.id)) changeNumber(number, this.numbers.get(number.id));
      this.numbers.set(number.id, now);
    }
    this.swapTexts();
    this.announce();
  }

  /** A name that gives way to another one in its place. */
  swapTexts() {
    for (const element of this.root.querySelectorAll("[data-swap]")) {
      const text = element.textContent;
      const before = this.texts.get(element);
      if (before !== undefined && before !== text) element.animate({ opacity: [0.2, 1] }, { duration: 250, easing: EASE_OUT });
      this.texts.set(element, text);
    }
  }

  scrolled() {
    document.getElementById("bar")?.toggleAttribute("data-motion-stuck", scrollY > 8);
    const found = document.getElementById("found");
    found?.toggleAttribute("data-motion-stuck", found.scrollTop > 8);
    this.stage.scrolled();
  }

  /** A new message comes up from below. One that asks nothing leaves by itself, for the eye only. */
  announce() {
    const toast = document.getElementById("toast");
    const text = toast?.textContent.trim();
    if (text === this.message) return;
    this.message = text;
    clearTimeout(this.quiet);
    toast?.removeAttribute("data-motion-quiet");
    if (text && !toast.querySelector("button, input, [data-busy]")) {
      this.quiet = setTimeout(() => toast.setAttribute("data-motion-quiet", ""), QUIET_AFTER);
    }
  }
}
