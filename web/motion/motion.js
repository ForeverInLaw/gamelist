// Everything that moves or shines. It watches the page and knows nothing of games, orders or filters: what it
// needs is in the DOM, as `#library > li`, `[data-cover]`, `[data-lamp]`, `dialog[data-from]`, `[data-title]`, `[data-number]`
// and `#toast`. What it adds itself is in attributes that start with `data-motion` and in `style`.
import { Card } from "./card.js";
import { Light } from "./light.js";
import { changeNumber, numberIn } from "./number.js";
import { Wall } from "./wall.js";

const QUIET_AFTER = 3200; // ms that a message stays if there is nothing to do about it

export class Motion {
  constructor(root) {
    this.root = root;
    this.wall = new Wall(root);
    this.light = new Light((dt) => this.wall.lampsAt(dt));
    this.wall.light = this.light;
    this.card = new Card(root, this.light);
    this.numbers = new Map();
    this.measureScrollbar();
    addEventListener("resize", () => {
      this.measureScrollbar();
      this.light.resize();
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

  /** Call it for tiles that came to the page outside of `follow`. */
  watch(tiles) { this.wall.watch(tiles); }

  after() {
    // What is read from the page comes before what is written to it.
    this.scrolled();
    const landing = this.card.after((id) => this.wall.placeOf(id));
    this.wall.after({ covered: Boolean(this.card.dialog), landing });
    for (const number of this.root.querySelectorAll("[data-number]")) {
      const now = numberIn(number);
      if (this.numbers.has(number.id)) changeNumber(number, this.numbers.get(number.id));
      this.numbers.set(number.id, now);
    }
    this.announce();
  }

  scrolled() {
    document.getElementById("bar")?.toggleAttribute("data-motion-stuck", scrollY > 8);
    this.light.wake();
  }

  /** A new message comes up from below. One that asks nothing leaves by itself, for the eye only. */
  announce() {
    const toast = document.getElementById("toast");
    const text = toast?.textContent.trim();
    if (text === this.message) return;
    this.message = text;
    clearTimeout(this.quiet);
    toast?.removeAttribute("data-motion-quiet");
    if (text && !toast.querySelector("button, input")) {
      this.quiet = setTimeout(() => toast.setAttribute("data-motion-quiet", ""), QUIET_AFTER);
    }
  }
}
