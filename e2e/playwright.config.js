import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  forbidOnly: true,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  // localhost, not a container name: the page needs a secure context.
  use: { baseURL: "http://localhost:8080" },
});
