// What the projector shows, and the large name that goes with it: the game that the page puts on its stage, or the one
// that is pointed at for as long as it is.
import { EASE_OUT, isCalm } from "./calm.js";
import { openTitle, setTitle } from "./title.js";

const STAGE = "#stage, #shared-head";
const PICTURE = "[data-art], [data-poster]";
const SPIN = [60, 60, 65, 75, 90, 110, 140, 180, 230]; // ms that each game stays before the picked one

const pictureOf = (element) => element && { art: element.dataset.art, poster: element.dataset.poster };
const nameOf = (tile) => tile.querySelector("h3").textContent;

export class Stage {
  constructor(root, projector) {
    this.root = root;
    this.projector = projector;
    this.preview = Object.assign(document.createElement("div"), { id: "motion-preview", ariaHidden: "true" });
    root.addEventListener("submit", ({ submitter }) => { this.isSpun = Boolean(submitter?.matches("[data-spin]")) && !isCalm(); }, true);
  }

  /** After an update of the page. `card` is the open dialog. */
  after(card) {
    this.card = card;
    this.element = this.root.querySelector(STAGE);
    const title = this.element?.querySelector("[data-title]");
    const name = title?.textContent;
    const isNew = name !== this.name;
    this.name = name;
    if (title) {
      const lines = setTitle(title);
      if (this.isSpun && isNew) this.spin(lines);
      else if (isNew) openTitle(lines);
    }
    this.isSpun = false;
    if (this.tile && !this.tile.isConnected) this.tile = null;
    this.show();
  }

  point(tile) {
    this.tile = tile;
    this.show();
  }

  show() {
    if (this.spinning) return;
    const { tile, card, element } = this;
    const lead = element?.matches(PICTURE) ? element : this.root.querySelector(`[data-wall] > :is(${PICTURE})`);
    this.projector.show(pictureOf(card ?? tile ?? lead));
    this.scrolled();
    // Under the results of a search, or far down the wall, nobody would see the name.
    const isInSight = element && !element.closest("[inert]") && element.getBoundingClientRect().bottom > innerHeight * 0.3;
    // The game that is on the stage already keeps its buttons there.
    const isAnother = tile?.querySelector("h3") && nameOf(tile) !== this.name;
    this.tell(isAnother && !card && isInSight ? tile : null);
  }

  /** The picture is bright only where it is what the page is about. */
  scrolled() {
    if (this.card) return this.projector.cover(0);
    if (!this.element || this.element.closest("[inert]")) return this.projector.cover(1);
    const { top, height } = this.element.getBoundingClientRect();
    return this.projector.cover(Math.min(1, Math.max(0, -top / (height * 0.75))));
  }

  /** Puts the name of a tile in the place of the one on the stage; without a tile that one comes back. */
  tell(tile, isQuick = false) {
    this.element?.toggleAttribute("data-motion-away", Boolean(tile));
    if (tile === this.told) return;
    this.told = tile;
    this.preview.toggleAttribute("data-shown", Boolean(tile));
    if (!tile) return;
    const place = this.element.querySelector("[data-title]").getBoundingClientRect();
    const title = Object.assign(document.createElement("p"), { className: "motion-name", textContent: nameOf(tile) });
    const facts = tile.querySelector(".caption p, h3 + p")?.cloneNode(true) ?? "";
    this.preview.replaceChildren(title, facts);
    Object.assign(this.preview.style, { left: `${place.left}px`, top: `${place.bottom + scrollY}px`, width: `${place.width}px` });
    if (!this.preview.isConnected) document.body.append(this.preview);
    const lines = setTitle(title);
    title.style.marginTop = `-${title.style.height}`;
    if (!isQuick) openTitle(lines);
  }

  /**
   * Runs through the names of other games before the one that was picked, slower and slower. Their pictures stay out of it:
   * a whole window that changes more than three times a second can set off a seizure.
   */
  async spin(lines) {
    const tiles = [...document.querySelectorAll('#library > [data-status="want_to_play"]')].filter((tile) => nameOf(tile) !== this.name);
    if (tiles.length < 2) return openTitle(lines);
    this.spinning = true;
    this.projector.prepare(pictureOf(this.element));
    this.projector.drawOut();
    let at = Math.floor(Math.random() * tiles.length);
    for (const ms of SPIN) {
      at = (at + 1 + Math.floor(Math.random() * (tiles.length - 1))) % tiles.length;
      if (!this.element?.isConnected || !tiles[at].isConnected) break;
      this.tell(tiles[at], true);
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
    this.spinning = false;
    this.show();
    const title = this.element?.querySelector("[data-title]");
    if (title && !this.told) openTitle(setTitle(title));
    this.element?.querySelector("#stage-actions")?.animate({ opacity: [0, 1] }, { duration: 250, easing: EASE_OUT });
    return undefined;
  }

  resize() {
    const title = this.element?.querySelector("[data-title]");
    if (title) setTitle(title);
    this.told = null;
    this.preview.removeAttribute("data-shown");
    this.show();
  }
}
