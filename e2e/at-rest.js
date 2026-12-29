/** Puts the wall at the top of the window: the stage above it takes up most of a tall one. */
export const wallAtTop = (page) => page.locator("#library").evaluate((list) => list.scrollIntoView());

/**
 * Resolves once everything has come to where it is going, so that a test can press on it. It looks at each frame, because
 * WebKit does not settle `finished` of every transition that has ended.
 */
export const atRest = (page) => page.evaluate(async () => {
  while (document.getAnimations().some(({ playState }) => playState === "running")) await new Promise(requestAnimationFrame);
});
