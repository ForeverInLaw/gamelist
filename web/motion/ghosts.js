import { EASE_OUT, isCalm } from "./calm.js";

const layer = Object.assign(document.createElement("div"), { id: "motion-ghosts", className: "motion-layer", ariaHidden: "true", inert: true });

const FLIGHT = { duration: 520, fill: "both" };
const LANDED = 26; // px, the width of a cover when it gets there

/**
 * Covers that were just taken travel to `target`, in turn; `taken` has pairs of a cover and its place. They are copies:
 * the covers stay where they are.
 */
export function sendTo(target, taken) {
  if (!target || taken.length === 0 || isCalm()) return;
  if (!layer.isConnected) document.body.append(layer);
  const to = target.getBoundingClientRect();
  taken.forEach(([cover, from], i) => {
    const copy = cover.cloneNode(true);
    for (const side of ["left", "top", "width", "height"]) copy.style[side] = `${from[side]}px`;
    copy.style.transformOrigin = "0 0";
    layer.append(copy);
    const delay = Math.min(i * 45, 360);
    const timing = { ...FLIGHT, delay };
    const [dx, dy] = [to.left - from.left, to.top + to.height / 2 - (LANDED * from.height) / from.width / 2 - from.top];
    // Each axis at its own pace makes an arc.
    copy.animate({ transform: ["none", `translateX(${dx}px)`] }, { ...timing, easing: "cubic-bezier(0.5, 0, 0.6, 1)" });
    copy.animate({ translate: ["0 0", `0 ${dy}px`], scale: [1, LANDED / from.width] }, { ...timing, easing: "cubic-bezier(0.3, 0, 0.2, 1)" });
    copy.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.08, 0.8, 1] }, timing).onfinish = () => copy.remove();
  });
  target.animate({ scale: [1, 1.08, 1] }, { duration: 250, delay: FLIGHT.duration - 90, easing: EASE_OUT });
}

/** Lets an element that has just left the page fade out where it was. */
export function fadeAway(element, rect) {
  if (!layer.isConnected) document.body.append(layer);
  for (const named of [element, ...element.querySelectorAll("[id]")]) named.removeAttribute("id");
  if (rect) {
    for (const side of ["left", "top", "width", "height"]) element.style[side] = `${rect[side]}px`;
  }
  layer.append(element);
  const frames = isCalm() || !rect ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ["none", "scale(0.96)"] };
  element.animate(frames, { duration: 150, easing: EASE_OUT, fill: "forwards" }).onfinish = () => element.remove();
}
