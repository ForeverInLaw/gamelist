/** Resolves once everything has come to where it is going, so that a test can press on it. */
export const atRest = (page) => page.evaluate(() =>
  Promise.allSettled(document.getAnimations().map((animation) => animation.finished)).then(() => {}));
