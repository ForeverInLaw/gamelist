/** Resolves once the tiles have come to where they are going, so that a test can press on one. */
export const atRest = (page) => page.evaluate(() =>
  Promise.allSettled(document.getAnimations().map((animation) => animation.finished)).then(() => {}));
