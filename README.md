# gamelist

A list of games to play, kept in your own browser. The server and the page logic are written in [Blood](https://github.com/anomalyco/blood) 0.0.26; the page logic runs as WebAssembly.

## Run

Needs Linux on x86-64 with Docker.

```bash
docker compose up --detach --build --wait
```

The site is at http://127.0.0.1:8791 and is not reachable from other machines. `GAMELIST_PORT` changes the port.

## Test

```bash
bash scripts/check.sh                      # everything: compiler, tests, a visit in a real browser, a server crash
bash scripts/blood.sh blood test client    # one part, in the pinned toolchain
```

Blood does not run on Windows. From Git Bash, the same work happens on a Linux host over SSH:

```bash
git config gamelist.host user@host         # once
bash scripts/remote.sh check
bash scripts/remote.sh blood test client
bash scripts/remote.sh deploy              # builds and starts the site in /opt/gamelist
```

After a change to `deps` in a `package.blood`, run `blood pkg lock` in the toolchain and commit `package.lock`.

## Layout

An event goes into the client; the whole page as HTML and a list of commands come out. The browser side only sends events, inserts the HTML and carries out the commands.

- `client/`: state, rules and HTML. `app.blood` is the entry, `event.blood` and `command.blood` are the contract with the browser, `game.blood`, `status.blood`, `rating.blood`, `note.blood` and `library.blood` are the data, `card.blood` is the game opened over the page, `filter.blood` is which part of the library is shown, `order.blood` is the chosen sort and the manual order, `reorder.blood` is how a game is moved in it, `replica.blood` merges two copies of the library, `document.blood` is how it is saved, `storage.blood` is what happens when saving fails, the saved data cannot be read or another tab saves, `manual.blood` is a game typed in by hand, `view.blood` is the page and `*_view.blood` its parts, `strings.blood` holds every text, `wasm.blood` is the thin export layer.
- `web/`: the page shell. `app.js` moves events and HTML, `commands.js` carries out commands, `storage.js` holds the saved document, `drag.js` drags tiles with [Sortable](https://github.com/SortableJS/Sortable), `client.js` calls the module. [Idiomorph](https://github.com/bigskysoftware/idiomorph) updates the page and keeps elements that have an `id`.
- `server/`: serves `web/` and sets the security headers.
- `e2e/`: the browser scenarios.

A change to `App.library` is saved by itself. The document keeps the time of the last change to each game, removals included. A tab that sees another tab's document merges it game by game, the later change wins, and saves only if that document lacked something. Anything new in the document that is not part of an `Entry` needs its own rule in `merge`.

An `Order` belongs to one list and knows its games only by id. It keeps the place of each game with the time it was put there, so two tabs can move different games at once. A new game goes to the top of the manual order.

To add a user action, add a variant to `Event`, handle it in `App.step`, and mark a form in the view with `data-event="variantName"`. The form's fields become the event's fields, and so does the button that sent it if it has a `name`. With `data-autosend` the form needs no button: it goes in a pause of typing, on leaving a field, before any other event and when the page is left. On a `<dialog>`, `data-event` names the event sent once it is closed; the `showModal` command opens it. A list with `data-drop="variantName"` can be reordered by dragging: the event gets the `data-id` of the game let go and of the one it was put before or after. While a game is held, `apply` keeps the page as it is and shows the latest state afterwards. The dragged copy has the class `sortable-drag`, and the gap it would fall into has `sortable-ghost`.
