// The way of a cover from the wall into the card and back.
import { EASE_OUT, isCalm } from "./calm.js";
import { fadeAway } from "./ghosts.js";
import { openTitle, setTitle } from "./title.js";

const FLIGHT = { duration: 460, easing: EASE_OUT };
const RISE = { duration: 350, easing: EASE_OUT, fill: "backwards" };
const STEP = 28; // ms between the controls

export class Card {
  constructor(root) { this.root = root; }

  before() {
    if (this.dialog) this.rect = coverOf(this.dialog).getBoundingClientRect();
  }

  /**
   * `placeOf(id)` says where the cover of a tile was. Returns the landing of a cover that has just left its
   * card, for the wall.
   */
  after(placeOf) {
    const { dialog: before } = this;
    const dialog = this.root.querySelector("dialog");
    this.dialog = dialog ?? undefined;
    if (dialog && dialog !== before) this.open(dialog, placeOf(dialog.dataset.from));
    else if (dialog) this.fitTitle();
    else if (before) return this.close(before);
    return undefined;
  }

  open(dialog, from) {
    const tile = document.getElementById(dialog.dataset.from);
    const small = tile?.querySelector("img");
    const cover = coverOf(dialog);
    const image = cover.querySelector("img");
    // What the wall already shows stands in until the large image is there.
    if (image && small?.currentSrc) image.style.background = `url("${encodeURI(decodeURI(small.currentSrc))}") center / cover`;
    tile?.setAttribute("data-motion-away", "");

    const place = cover.getBoundingClientRect();
    if (from && !isCalm()) {
      cover.animate({ transform: [`translate(${from.left - place.left}px, ${from.top - place.top}px) scale(${from.width / place.width})`, "none"] }, FLIGHT);
    } else {
      cover.animate({ opacity: [0, 1] }, RISE);
    }
    this.enter(dialog);
  }

  enter(dialog) {
    const calm = isCalm();
    openTitle(this.fitTitle());
    const parts = [dialog.querySelector(".card-close"), ...dialog.querySelector(".card-controls").children];
    parts.forEach((part, i) => {
      const frames = calm ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["translateY(12px)", "none"] };
      part.animate(frames, { ...RISE, delay: calm ? 0 : i * STEP });
    });
  }

  fitTitle() { return setTitle(this.dialog.querySelector("[data-title]")); }

  close(dialog) {
    const id = dialog.dataset.from;
    const tile = document.getElementById(id);
    tile?.removeAttribute("data-motion-away");
    const article = dialog.querySelector("article");
    const image = article.querySelector("img");
    // Without a place to go back to, the cover fades with the rest of the card.
    if (tile) coverOf(article).remove();
    fadeAway(article);
    return tile ? { id, rect: this.rect, image } : undefined;
  }

  resize() {
    if (this.dialog) this.fitTitle();
  }
}

const coverOf = (element) => element.querySelector("[data-cover]");
