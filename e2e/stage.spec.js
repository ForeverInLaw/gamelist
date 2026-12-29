import { expect, test } from "@playwright/test";
import { atRest } from "./at-rest.js";
import { stubGames } from "./catalog.js";

const game = (id, name) => ({ id, name, year: 2020, platforms: ["PC"], genres: ["Indie"], cover: null, art: null });

test("a first visit starts a list with one press, and the stage leads on from there", async ({ page }) => {
  await stubGames(page, [game(113112, "Hades"), game(26226, "Celeste"), game(72, "Portal 2")]);
  // High enough for a cover and the stage together: out of sight the stage shows nobody.
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/");
  await expect(page.getByText("What will you play next?")).toBeVisible();
  for (const name of ["Hades", "Celeste", "Portal 2"]) await page.getByRole("button", { name: `Add ${name} (2020)` }).click();

  const stage = page.getByRole("region", { name: /Up next|Picked for you|Playing now/ });
  await expect(stage).toContainText("Portal 2");

  await test.step("a cover that is pointed at takes the stage for as long as it is", async () => {
    const preview = page.locator("#motion-preview");
    await page.evaluate(() => scrollTo(0, 0));
    await atRest(page);
    // By hand: hover() scrolls the page in Firefox, and then the stage is out of sight.
    const pointAt = async (name) => {
      const { x, y } = await page.getByRole("button", { name: `Open ${name}` }).boundingBox();
      await page.mouse.move(x + 40, y + 40);
    };
    await pointAt("Hades");
    await expect(preview).toContainText("Hades");
    await expect(preview).toHaveCSS("opacity", "1");
    // The one that is on the stage already leaves it as it is.
    await pointAt("Portal 2");
    await expect(preview).toHaveCSS("opacity", "0");
    await pointAt("Hades");
    await expect(preview).toHaveCSS("opacity", "1");
    await stage.getByRole("button", { name: "Details" }).hover();
    await expect(preview).toHaveCSS("opacity", "0");
  });

  await test.step("a game is picked by chance and started", async () => {
    await stage.getByRole("button", { name: "Pick one for me" }).press("Enter");
    await expect(stage).toContainText("Picked for you");
    await expect(stage).not.toContainText("Portal 2");
    await stage.getByRole("button", { name: "Start playing" }).click();
    await expect(stage).toContainText("Playing now");
    await expect(page.getByRole("navigation").getByRole("button", { name: "Playing 1" })).toBeVisible();
  });

  await test.step("its card opens from the stage and gives the focus back", async () => {
    await stage.getByRole("button", { name: "Details" }).press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  });
});
