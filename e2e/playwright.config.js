import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  forbidOnly: true,
  // Each test has a browser context, and so a saved list, of its own. The check gives them 2 processors and 2 GB;
  // more workers than this only wait for each other, and timing gets rough.
  fullyParallel: true,
  workers: 3,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  // localhost, not a container name: the page needs a secure context.
  use: { baseURL: "http://localhost:8080" },
});
