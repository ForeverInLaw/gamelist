// The way of a cover from the wall into the card and back, and the light of the open card.
import { EASE_OUT, isCalm } from "./calm.js";
import { fadeAway } from "./ghosts.js";
import { paletteNow, paletteOf } from "./palette.js";
import { setTitle } from "./title.js";

const FLIGHT = { duration: 460, easing: EASE_OUT };
const RISE = { duration: 350, easing: EASE_OUT, fill: "backwards" };
const OPENING = { duration: 520, easing: EASE_OUT };
const STEP = 28; // ms between the controls
const upright = matchMedia("(max-aspect-ratio: 6/5)");

export class Card {
  constructor(root, light) {
    this.root = root;
    this.light = light;
    root.addEventListener("pointermove", ({ clientX, pointerType }) => {
      if (this.dialog && pointerType === "mouse") light.scan(clientX / innerWidth - 0.5);
    });
    for (const type of ["change", "submit"]) root.addEventListener(type, ({ target }) => target.closest("dialog") && light.flash());
  }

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
    const palette = paletteNow(small);
    this.colour(dialog, palette);
    // What the wall already shows stands in until the large image is there.
    if (image && small?.currentSrc) image.style.background = `url("${encodeURI(decodeURI(small.currentSrc))}") center / cover`;
    if (image) this.readLate(dialog, image);
    tile?.setAttribute("data-motion-away", "");

    const place = cover.getBoundingClientRect();
    if (from && !isCalm()) {
      cover.animate({ transform: [`translate(${from.left - place.left}px, ${from.top - place.top}px) scale(${from.width / place.width})`, "none"] }, FLIGHT);
    } else {
      cover.animate({ opacity: [0, 1] }, RISE);
    }
    this.shine(palette);
    this.light.wake(FLIGHT.duration);
    this.enter(dialog);
  }

  /** The wall may not have read the colours yet. */
  async readLate(dialog, image) {
    await image.decode().catch(() => undefined);
    if (!image.naturalWidth) return;
    const palette = await paletteOf(image);
    if (this.dialog !== dialog) return;
    this.colour(dialog, palette);
    this.shine(palette);
  }

  shine(palette) {
    const cover = coverOf(this.dialog);
    this.light.open(() => cover.getBoundingClientRect(), palette, upright.matches);
  }

  colour(dialog, { lamp, ink }) {
    const { style } = dialog.querySelector("article");
    style.setProperty("--lamp", lamp);
    style.setProperty("--ink", ink);
  }

  enter(dialog) {
    const calm = isCalm();
    for (const { element, stretch } of this.fitTitle()) {
      if (!calm) element.animate({ fontStretch: ["50%", stretch] }, OPENING);
    }
    const parts = [dialog.querySelector(".card-close"), ...dialog.querySelector(".card-controls").children, dialog.querySelector("[data-title]")];
    parts.forEach((part, i) => {
      const frames = calm ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["translateY(12px)", "none"] };
      part.animate(frames, { ...RISE, delay: calm ? 0 : i * STEP });
    });
  }

  fitTitle() {
    const title = this.dialog.querySelector("[data-title]");
    const { paddingRight, maxHeight } = getComputedStyle(title);
    return setTitle(title, title.clientWidth - Number.parseFloat(paddingRight), Number.parseFloat(maxHeight));
  }

  close(dialog) {
    const id = dialog.dataset.from;
    const tile = document.getElementById(id);
    tile?.removeAttribute("data-motion-away");
    // The beams go back with the cover.
    this.light.close(() => (tile ? coverOf(tile).getBoundingClientRect() : this.rect));
    const article = dialog.querySelector("article");
    const image = article.querySelector("img");
    // Without a place to go back to, the cover fades with the rest of the card.
    if (tile) coverOf(article).remove();
    fadeAway(article);
    return tile ? { id, rect: this.rect, image } : undefined;
  }

  resize() {
    if (!this.dialog) return;
    this.fitTitle();
    this.shine(paletteNow(coverOf(this.dialog).querySelector("img")));
  }
}

const coverOf = (element) => element.querySelector("[data-cover]");
