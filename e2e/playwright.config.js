import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  forbidOnly: true,
  // Each test has a browser context, and so a saved list, of its own. The check gives each browser 1.6 processors;
  // more workers than this only wait for each other, and timing gets rough.
  fullyParallel: true,
  workers: 2,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  // localhost, not a container name: the page needs a secure context.
  use: { baseURL: "http://localhost:8080" },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    // Without a graphics card this one paints the light of the covers a few times a second, and Playwright waits for frames.
    { name: "webkit", use: { browserName: "webkit" }, timeout: 60_000, expect: { timeout: 10_000 } },
  ],
});
