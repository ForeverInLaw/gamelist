const query = matchMedia("(prefers-reduced-motion: reduce)");

/** Whether the visitor asked for less motion: then things fade where they stand and nothing travels. */
export const isCalm = () => query.matches;

export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
