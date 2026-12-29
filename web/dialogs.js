// What a press means where a dialog is open, or has just opened.
export function guardDialogs(root) {
  // The second press of a double click falls on whatever the first one has put under the pointer. In a dialog that has just
  // opened that could be anything, such as the button that removes the game.
  // The same goes for a button marked `data-single`, which does the next thing after each press.
  let clickedIn = null;
  root.addEventListener("click", (click) => {
    const dialog = click.target.closest("dialog");
    if (click.detail > 1 && (dialog !== clickedIn || click.target.closest("[data-single]"))) {
      click.preventDefault();
      click.stopImmediatePropagation();
    } else clickedIn = dialog;
  }, true);

  // A press outside a dialog closes it. Both ends of the press count: selecting text may end outside.
  let pressed;
  root.addEventListener("pointerdown", ({ target }) => { pressed = target; });
  root.addEventListener("click", ({ target }) => {
    if (target instanceof HTMLDialogElement && target === pressed) target.close();
  });
}
