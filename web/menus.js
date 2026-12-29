// The menus of the page: popovers with forms in them.

/**
 * Many tiles share one menu. The button that opens it says which tile it is about: its `value` goes into the field of
 * the same `name`, and its label becomes that of the menu.
 */
function aim(button) {
  const menu = button.popoverTargetElement;
  const field = button.name && menu.querySelector(`input[name="${button.name}"]`);
  if (!field) return;
  field.value = button.value;
  menu.setAttribute("aria-labelledby", button.id);
}

export function runMenus(root) {
  root.addEventListener("click", ({ target }) => {
    const button = target.closest("button[popovertarget]");
    if (button) aim(button);
  }, true);

  // While the button of a popover has the focus, a key named in `aria-keyshortcuts` presses that choice.
  root.addEventListener("keydown", (key) => {
    if (key.altKey || key.ctrlKey || key.metaKey || key.shiftKey) return;
    const choices = key.target.popoverTargetElement ?? key.target.closest("[popover]");
    const choice = [...choices?.querySelectorAll("[aria-keyshortcuts]") ?? []]
      .find((button) => button.getAttribute("aria-keyshortcuts").split(" ").includes(key.key));
    if (!choice) return;
    key.preventDefault();
    if (key.target.popoverTargetElement) aim(key.target);
    choice.click();
  });

  // A menu that the focus has left is done with. The browser closes it only for a press outside.
  root.addEventListener("focusin", ({ target }) => {
    for (const menu of root.querySelectorAll(":popover-open")) {
      if (!menu.contains(target) && target.popoverTargetElement !== menu) menu.hidePopover();
    }
  });

  // A press on one of several choices is final and closes their menu. The arrow keys only try them out: such a click has
  // no `detail`.
  root.addEventListener("click", ({ target, detail }) => {
    if (detail > 0 && target.type === "radio") target.closest("[popover]")?.hidePopover();
  });
}
