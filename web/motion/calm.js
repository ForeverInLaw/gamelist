const query = matchMedia("(prefers-reduced-motion: reduce)");

/** Whether the visitor asked for less motion: then things fade where they stand and nothing travels. */
export const isCalm = () => query.matches;

/** The one in tokens.css. A module runs once the styles in the head are there. */
export const EASE_OUT = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
