/** Options for a page on a phone, as far as the browser can be one: Firefox has no such mode, but does know touch. */
export const phone = (browserName, viewport = { width: 390, height: 844 }) =>
  ({ hasTouch: true, viewport, ...(browserName === "firefox" ? {} : { isMobile: true }) });
