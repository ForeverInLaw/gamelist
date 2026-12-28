import { expect, test } from "@playwright/test";

const MARKUP = `<img src=x onerror="alert(1)"> & "quotes"`;

test("a visitor adds games, reloads, and survives a crash of the client", async ({ page }) => {
  const problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("dialog", (dialog) => problems.push(`dialog: ${dialog.message()}`));
  page.on("console", (line) => line.type() === "error" && problems.push(line.text()));
  await page.addInitScript(makeCrashable);

  const field = page.getByLabel("Game name");
  const tiles = page.getByRole("list", { name: "Library" }).getByRole("listitem");
  const add = async (name) => {
    await field.pressSequentially(name);
    await field.press("Enter");
  };

  await page.goto("/");

  await test.step("a new tile leaves the other elements and the focus alone", async () => {
    await add("Hades");
    await expect(tiles).toHaveText(["Hades"]);
    const input = await field.elementHandle();
    const first = await tiles.first().elementHandle();

    await add("Celeste");
    await expect(tiles).toHaveText(["Celeste", "Hades"]);
    await expect(field).toHaveValue("");
    expect(await input.evaluate((node) => node.isConnected && node === document.activeElement)).toBe(true);
    expect(await first.evaluate((node) => node === document.querySelector("#library").lastElementChild)).toBe(true);
  });

  await test.step("a name with markup is text", async () => {
    await add(MARKUP);
    await expect(tiles.first()).toHaveText(MARKUP);
    await expect(page.locator("#library img")).toHaveCount(0);
  });

  await test.step("the games are there after a reload", async () => {
    await page.reload();
    await expect(tiles).toHaveText([MARKUP, "Celeste", "Hades"]);
  });

  expect(problems).toEqual([]);

  await test.step("an inline script is refused by the policy", async () => {
    await page.evaluate(() => {
      const script = document.createElement("script");
      script.textContent = "window.inlineRan = true";
      document.body.append(script);
    });
    expect(await page.evaluate(() => window.inlineRan)).toBeUndefined();
  });

  await test.step("after a trap the page goes on from the saved games", async () => {
    await page.evaluate(() => { window.crashNext = true; });
    await add("Lost");
    await expect(page.getByRole("alert")).toContainText("the last change was lost");
    await expect(tiles).toHaveText([MARKUP, "Celeste", "Hades"]);

    await field.fill("");
    await add("Portal 2");
    await expect(tiles).toHaveText(["Portal 2", MARKUP, "Celeste", "Hades"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

/** Lets the test set `crashNext`: from the next event on, this client traps on every call, as it does after a real trap. */
function makeCrashable() {
  const Instance = WebAssembly.Instance;
  WebAssembly.Instance = function (...args) {
    const { exports } = new Instance(...args);
    let dead = false;
    const gl_send = (session, at, length) => {
      dead ||= window.crashNext;
      window.crashNext = false;
      // The module traps on a session it never opened.
      return exports.gl_send(dead ? 12345n : session, at, length);
    };
    return { exports: { ...exports, gl_send } };
  };
}
