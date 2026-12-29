// Puts the HTML of the client into the page. What is there already stays the same element, by its `id`.
import { exchangeTiles } from "./tiles.js";
import { Idiomorph } from "./vendor/idiomorph-0.8.0/idiomorph.esm.js";

// More tiles than fit on a screen.
const FIRST_SCREEN = 60;

export class Page {
  // The HTML as it was last put there, or nothing if the page may differ from it.
  #shown;
  // The frame that adds the rest of a long list.
  #late;
  #root;
  #motion;

  constructor(root, motion) {
    this.#root = root;
    this.#motion = motion;
  }

  /** `isNewView` means that the list is read from its start. The fields of the form `kept` are not updated. */
  render(html, { isNewView = false, kept } = {}) {
    // The answer to a save rarely changes anything, and comparing the text of the page is much cheaper than its elements.
    if (html === this.#shown) return;
    this.#shown = kept ? undefined : html;
    cancelAnimationFrame(this.#late);
    const next = this.#parse(html);
    if (isNewView) this.#showLater([...next.querySelectorAll("#library > li")].slice(FIRST_SCREEN));
    Idiomorph.morph(this.#root, next, {
      morphStyle: "outerHTML",
      callbacks: {
        beforeAttributeUpdated: (name, element, change) => {
          if (this.#motion.owns(name)) return false;
          if (kept && element.form === kept) return false;
          // Set in menus.js.
          if (name === "aria-labelledby" && element.popover) return false;
          // A field without a `value` in the HTML belongs to the visitor, so an update leaves its text alone.
          // Whether a dialog is `open` is the browser's business.
          return !(change === "remove" && (name === "value" || name === "open"));
        },
        // Most of the page stays the same. Skipping those parts whole keeps a large library quick.
        beforeNodeMorphed: (element, next) => {
          if (element.isEqualNode(next) || this.#motion.holds(element, next)) return false;
          if (!element.matches?.("[data-wall]")) return true;
          exchangeTiles(element, next);
          return !element.isEqualNode(next);
        },
      },
    });
  }

  /** Call it when something else has moved elements of the page. */
  forget() { this.#shown = undefined; }

  /**
   * In a document of its own: what enters this one starts to load its images, even if it never gets to the page.
   * Parsed inside a copy of the root, because moving thousands of elements into one takes as long as parsing them.
   */
  #parse(html) {
    const [opening, closing] = this.#root.cloneNode().outerHTML.split(/(?=<\/)/);
    return new DOMParser().parseFromString(opening + html + closing, "text/html").body.firstElementChild;
  }

  /** Adds the tiles far down a long list once the first screen of it is there: the press gets its answer sooner. */
  #showLater(tiles) {
    if (tiles.length === 0) return;
    for (const tile of tiles) tile.remove();
    let added = 0;
    // Each time as many as there are already, so that no frame has to wait for all of them.
    const more = () => {
      const part = tiles.slice(added, added + FIRST_SCREEN + added);
      added += part.length;
      document.getElementById("library").append(...part);
      if (added < tiles.length) this.#late = requestAnimationFrame(more);
    };
    // A frame is painted before the first of them.
    this.#late = requestAnimationFrame(() => { this.#late = requestAnimationFrame(more); });
  }
}
