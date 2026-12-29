import { expect, test } from "@playwright/test";
import { addByHand } from "./by-hand.js";
import { hold, holdable } from "./tabs.js";

const cover = (page, name) => page.getByRole("button", { name: `Open ${name}` });
const card = (page, name) => page.getByRole("dialog", { name });
const note = (page) => page.getByRole("textbox", { name: "Note" });
const rating = (page, name) => page.getByRole("group", { name: "Rating" }).getByRole("radio", { name, exact: true });
const tile = (page, name) => page.getByRole("list", { name: "Library", includeHidden: true })
  .getByRole("listitem", { includeHidden: true }).filter({ hasText: name });
const savedNote = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("gamelist")).entries.at(-1).note);
const caret = (page) => note(page).evaluate((field) => [field === document.activeElement, field.selectionStart, field.selectionEnd]);

async function start(page, ...names) {
  await page.goto("/");
  await addByHand(page, ...names);
}

/** A press next to the dialog. */
const pressOutside = (page) => page.mouse.click(5, 5);

test("a card opens over the page and closes with Escape, a press outside and its button, back to the cover", async ({ page }) => {
  await start(page, "Hades", "Celeste");
  const ways = [
    () => page.keyboard.press("Escape"),
    () => pressOutside(page),
    () => card(page, "Hades").getByRole("button", { name: "Close" }).click(),
  ];
  for (const close of ways) {
    await cover(page, "Hades").press("Enter");
    await expect(card(page, "Hades")).toBeVisible();
    expect(await card(page, "Hades").evaluate((dialog) => dialog.matches(":modal") && dialog.contains(document.activeElement))).toBe(true);
    await close();
    await expect(card(page, "Hades")).toHaveCount(0);
    await expect(cover(page, "Hades")).toBeFocused();
  }

  await cover(page, "Celeste").dblclick();
  await expect(card(page, "Celeste")).toBeVisible();

  // The news of a closing comes later than the closing, here even after the next opening.
  await cover(page, "Celeste").evaluate((button) => {
    document.getElementById("card").close();
    button.click();
  });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(card(page, "Celeste")).toBeVisible();
});

test("a rating is given by mouse, keyboard and touch, and is in the grid at once", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true });
  await start(page, "Hades");
  await cover(page, "Hades").tap();
  await rating(page, "8").click();
  await expect(tile(page, "Hades")).toContainText("8/10");
  await page.keyboard.press("ArrowRight");
  await expect(rating(page, "9")).toBeFocused();
  await expect(rating(page, "9")).toBeChecked();
  await expect(tile(page, "Hades")).toContainText("9/10");
  await rating(page, "3").tap();
  await expect(tile(page, "Hades")).toContainText("3/10");
  await rating(page, "None").tap();
  await expect(tile(page, "Hades")).not.toContainText("/10");
  await expect(rating(page, "None")).toBeChecked();
  await page.close();
});

test("the focus goes to the nearest game when the card's game has left the filter", async ({ page }) => {
  await start(page, "Hades", "Celeste", "Portal");
  await page.getByRole("navigation").getByRole("button", { name: "Want to play" }).click();
  await cover(page, "Celeste").click();
  const playing = card(page, "Celeste").getByRole("button", { name: "Playing" });
  await playing.press("Enter");
  await expect(playing).toHaveAttribute("aria-pressed", "true");
  await expect(playing).toBeFocused();
  await expect(tile(page, "Celeste")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(cover(page, "Hades")).toBeFocused();
});

test("a game removed from its card comes back with its rating and note", async ({ page }) => {
  await start(page, "Hades");
  // The message about the game has left by itself: the next one must be able to take the focus all the same.
  await expect(page.getByRole("status")).toBeHidden();
  await cover(page, "Hades").click();
  await rating(page, "10").click();
  await note(page).fill("co-op");
  await card(page, "Hades").getByRole("button", { name: "Remove from library" }).click();
  await expect(card(page, "Hades")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tile(page, "Hades")).toContainText("10/10");
  await cover(page, "Hades").click();
  await expect(note(page)).toHaveValue("co-op");
});

test.describe("a note", () => {
  const TEXT = `\n<b>Anna</b> said: "play & relax"\n\n🎮 с геймпадом`;

  test("keeps every character, the caret and the focus while it is saved and the page changes", async ({ page }) => {
    await start(page, "Hades");
    await cover(page, "Hades").click();
    await note(page).pressSequentially("co-op with Bob", { delay: 60 });
    await page.keyboard.press("Home");
    // Longer than the pause, so that saves happen between the letters too.
    for (const letter of "play ") {
      await page.keyboard.type(letter);
      await page.waitForTimeout(letter === "a" ? 600 : 30);
    }
    await expect(note(page)).toHaveValue("play co-op with Bob");
    expect(await caret(page)).toEqual([true, 5, 5]);
    await expect.poll(() => savedNote(page)).toBe("play co-op with Bob");
    expect(await caret(page)).toEqual([true, 5, 5]);

    // Selecting past the edge of the card is not a press outside.
    const box = await note(page).boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect(card(page, "Hades")).toBeVisible();
  });

  test("is not lost when the card or the page is closed right after typing, and is shown as text", async ({ page }) => {
    await start(page, "Hades");
    await cover(page, "Hades").click();
    await note(page).fill(TEXT);
    await page.keyboard.press("Escape");
    await cover(page, "Hades").click();
    await expect(note(page)).toHaveValue(TEXT);
    await expect(page.locator("#card b")).toHaveCount(0);

    await note(page).press("End");
    await note(page).fill(`${TEXT}!`);
    await page.reload();
    await cover(page, "Hades").click();
    await expect(note(page)).toHaveValue(`${TEXT}!`);
  });

  test("says that it is full only when it is", async ({ page }) => {
    await start(page, "Hades");
    await cover(page, "Hades").click();
    const full = page.getByText("up to 2000 characters");
    await note(page).fill("x".repeat(1999));
    await expect.poll(async () => (await savedNote(page)).length).toBe(1999);
    await expect(full).toHaveCount(0);
    await note(page).press("End");
    await page.keyboard.type("yz");
    await expect(full).toBeVisible();
    await expect(note(page)).toHaveValue(`${"x".repeat(1999)}y`);
  });
});

test.describe("with a second tab", () => {
  test("what it saves does not touch the note being typed", async ({ context }) => {
    const [one, two] = [await context.newPage(), await context.newPage()];
    await start(one, "Hades");
    await two.goto("/");
    await cover(one, "Hades").click();
    await cover(two, "Hades").click();

    await note(one).pressSequentially("co-op with Bob");
    await one.keyboard.press("Home");
    await expect.poll(() => savedNote(two)).toBe("co-op with Bob");
    await expect(note(two)).toHaveValue("co-op with Bob");

    // With the timers stopped the text is typed but not sent, and at that moment the other tab saves another note for the same game.
    await one.clock.install();
    await one.clock.pauseAt(Date.now() + 1000);
    await one.keyboard.type("play ");
    await note(two).fill("an older thought");
    await note(two).press("Tab");
    await expect(note(two)).toHaveValue("play co-op with Bob");
    await expect(note(one)).toHaveValue("play co-op with Bob");
    expect(await caret(one)).toEqual([true, 5, 5]);

    await rating(two, "8").click();
    await expect(tile(one, "Hades")).toContainText("8/10");
    await expect(rating(one, "8")).toBeChecked();
    expect(await caret(one)).toEqual([true, 5, 5]);
  });

  test("a rating given before hearing of the other tab's rating is the one that stays", async ({ context }) => {
    await holdable(context);
    const [one, two] = [await context.newPage(), await context.newPage()];
    await start(one, "Hades");
    await two.goto("/");
    await cover(one, "Hades").click();
    await cover(two, "Hades").click();
    await hold(one);
    await rating(two, "5").click();
    await expect(tile(two, "Hades")).toContainText("5/10");
    await rating(one, "8").click();
    await expect(tile(one, "Hades")).toContainText("8/10");
    await expect(rating(two, "8")).toBeChecked();
  });

  test("a card closes when its game is removed there", async ({ context }) => {
    const [one, two] = [await context.newPage(), await context.newPage()];
    await start(one, "Hades", "Celeste");
    await two.goto("/");
    await cover(one, "Celeste").click();
    // With the timers stopped the note is typed but not sent. One sent after the removal would bring the game back.
    await one.clock.install();
    await one.clock.pauseAt(Date.now() + 1000);
    await note(one).pressSequentially("half-ty");
    await two.getByRole("button", { name: "Remove Celeste" }).click();
    await expect(card(one, "Celeste")).toHaveCount(0);
    await expect(one.getByRole("status")).toHaveText("Celeste was removed in another tab");
    await expect(cover(one, "Hades")).toBeFocused();
  });
});
