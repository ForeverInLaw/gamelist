import { EASE_OUT, isCalm } from "./calm.js";

const TIMING = { duration: 400, easing: EASE_OUT, fill: "both" };

/** The number that an element shows, or is about to show. */
export const numberIn = (element) =>
  [...element.childNodes].map((part) => (part.firstChild ?? part).textContent).join("").trim();

/** Shows a changed number digit by digit: the old one leaves the way the value went, the new one follows. */
export function changeNumber(element, before) {
  const after = numberIn(element);
  if (isCalm() || before === after) return;
  const way = Number(after) > Number(before) ? 1 : -1;
  const [old, now] = [before.padStart(after.length), after.padStart(before.length)];
  const running = [];
  element.replaceChildren(...[...now].map((digit, i) => {
    if (old[i] === digit) return digit;
    const slot = Object.assign(document.createElement("span"), { className: "motion-digit" });
    const [coming, leaving] = [document.createElement("span"), document.createElement("span")];
    [coming.textContent, leaving.textContent, leaving.ariaHidden] = [digit.trim(), old[i].trim(), "true"];
    coming.className = "motion-digit";
    slot.append(coming, leaving);
    running.push(
      coming.animate({ opacity: [0, 1], transform: [`translateY(${way * 0.45}em)`, "none"] }, TIMING),
      leaving.animate({ opacity: [1, 0], transform: ["none", `translateY(${way * -0.45}em)`] }, TIMING),
    );
    return slot;
  }));
  // A later update of the page has replaced all this if it came first.
  running[0].onfinish = () => running[0].effect.target.isConnected && element.replaceChildren(after);
}
