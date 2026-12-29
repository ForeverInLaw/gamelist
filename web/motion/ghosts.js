import { EASE_OUT, isCalm } from "./calm.js";

const layer = Object.assign(document.createElement("div"), { id: "motion-ghosts", className: "motion-layer", ariaHidden: "true", inert: true });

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
