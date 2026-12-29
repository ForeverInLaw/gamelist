# gamelist

A list of games to play, kept in your own browser. The server and the page logic are written in [Blood](https://github.com/anomalyco/blood) 0.0.26; the page logic runs as WebAssembly.

## Run

Needs Linux on x86-64 with Docker.

```bash
docker compose up --detach --build --wait
```

The site is at http://127.0.0.1:8791 and is not reachable from other machines. `GAMELIST_PORT` changes the port.

The search asks [IGDB](https://api-docs.igdb.com/#account-creation), which needs the keys of a Twitch application. Put them into `.env` next to `compose.yaml`; only the server reads them. Without them everything except the search works.

```
TWITCH_CLIENT_ID=...
TWITCH_CLIENT_SECRET=...
```

### Limits

IGDB takes 4 requests a second and 8 at once from the whole site. The server starts one at most every 300 ms, keeps answers in memory for 12 hours (up to 2,000 of them or 16 MB), and lets a search wait up to 3 seconds for its turn. One visitor may start 40 searches in a row and then one a second, 4 at the same time; answers the server already has do not count. Asking for the games of a shared list counts like a search, up to 100 games at a time. Past any of these limits the answer is 429 with `Retry-After`.

By default all visitors count as one, because on the published port anyone can write any address into a header.

### Behind a Cloudflare Tunnel

With the tunnel the site has a second port, 8081, and only there the server believes the `CF-Connecting-IP` header. An IPv6 network (/64) counts as one visitor.

1. Put `TUNNEL_TOKEN=...` into `.env.tunnel` next to `compose.yaml`, readable only by its owner.
2. In Cloudflare, point the public hostname of the tunnel at `http://site:8081`, not at 8080. Leave the managed transform "Remove visitor IP headers" and Pseudo IPv4 off. Turn on "Always Use HTTPS": over plain HTTP browsers withhold a function that the page needs.
3. `COMPOSE_PROFILES=tunnel docker compose up --detach --build --wait` starts the site and the tunnel; with `--profile` the port would stay closed. `scripts/remote.sh deploy` does the same once the file is there.

Never add 8081 to `ports`, and let no other container join the project's network: whoever reaches this port can pretend to be any visitor.

## Test

```bash
bash scripts/check.sh                      # everything: compiler, tests, visits in Chromium, Firefox and WebKit, a server crash
bash scripts/blood.sh blood test client    # one part, in the pinned toolchain
```

Blood does not run on Windows. From Git Bash, the same work happens on a Linux host over SSH:

```bash
git config gamelist.host user@host         # once
bash scripts/remote.sh check
bash scripts/remote.sh blood test client
bash scripts/remote.sh deploy              # builds and starts the site in /opt/gamelist
```

Deploying takes the files as they are in the working tree. To return to an earlier version, `git switch --detach` to its commit and deploy again. Versions without the `tunnel` service in `compose.yaml` are an exception: their script deletes `.env.tunnel` and leaves the domain without a site, so `git revert` the later changes instead and keep the tunnel. A list saved by a newer version may be unreadable to an older one; the page then says so and leaves the list as it is.

After a change to `deps` in a `package.blood`, run `blood pkg lock` in the toolchain and commit `package.lock`.

## Layout

An event goes into the client; the whole page as HTML and a list of commands come out. The browser side only sends events, inserts the HTML and carries out the commands.

- `client/`: state, rules and HTML. `app.blood` is the entry, `event.blood` and `command.blood` are the contract with the browser, `game.blood`, `status.blood`, `rating.blood`, `note.blood` and `library.blood` are the data, `card.blood` is the game opened over the page, `filter.blood` is which part of the library is shown, `order.blood` is the chosen sort and the manual order, `reorder.blood` is how a game is moved in it, `playlist.blood` is a playlist and how two copies of it are merged, `playlist_edit.blood` is what the visitor does with playlists, `replica.blood` merges two copies of the library, `document.blood` is how it is saved, `backup.blood` is loading a file and undoing that, `backup_file.blood` decides which files are taken, `storage.blood` is what happens when saving fails, the saved data cannot be read or another tab saves, `search.blood` is finding games in the catalog, `stage.blood` is the game shown large and what the page asks the catalog for by itself, `manual.blood` is a game typed in by hand, `link.blood` is the format of a link to a list, `shared.blood` is what a visitor does with the list behind one, `view.blood` is the page and `*_view.blood` its parts, `strings.blood` holds every text, `wasm.blood` is the thin export layer.
- `web/`: the page shell. `app.js` moves events and HTML, `page.js` puts the HTML into the page, `tiles.js` exchanges the tiles of a long list, `menus.js` runs the menus, `dialogs.js` settles what a press around a dialog means, `commands.js` carries out commands, `storage.js` holds the saved document, `search.js` asks the server for games by text or by ids, `drag.js` drags tiles with [Sortable](https://github.com/SortableJS/Sortable), `client.js` calls the module. [Idiomorph](https://github.com/bigskysoftware/idiomorph) updates the page and keeps elements that have an `id`; a long list that replaces another one gets its first screen at once and the rest over the next frames.
- `web/styles/`: one file for each part of the page. `tokens.css` names every colour, size, space, duration and layer, and the others take them from there. `web/fonts/` holds the fonts with their licences.
- `web/motion/`: everything that moves and shines. `motion.js` is its only entrance: `follow(change)` looks at the page before and after a change and animates the difference. It knows the DOM and no rules of the list.
- `server/`: serves `web/`, sets the security headers and answers `/api/search` and `/api/games`. `catalog.blood` is the interface to a source of games and names no source; `igdb.blood` is the one in use, with its query in `igdb_query.blood`, the order of results in `ranking.blood`, the access token in `twitch.blood` and the limits of IGDB in `pace.blood`. `catalog_cache.blood` keeps the answers, `visitors.blood` limits one visitor, `listener.blood` serves a port.
- `titles/`: how the letters of titles are compared, for the server and the client alike.
- `e2e/`: the browser scenarios.

A change to `App.library` is saved by itself. The document keeps the time of the last change to each game, removals included. A tab that sees another tab's document merges it game by game, the later change wins, and saves only if that document lacked something. Anything new in the document that is not part of an `Entry` needs its own rule in `merge`.

An `Order` belongs to one list and knows its games only by id. It keeps the place of each game with the time it was put there, so two tabs can move different games at once. A new game goes to the top of the manual order.

A `Playlist` has an `Order` of its own and knows its games only by id too. `App.list` returns the games the page is about as a `Library`: all of them, or those of the open playlist. The grid, the filter, the counts, the sort and the moves work on that and do not know which of the two it is. Each part of a playlist (name, membership of each game, order, deletion) keeps the time of its last change. A deleted playlist stays in the document, but without its contents from the next visit on. A game removed from the library keeps its membership and is not shown; adding it again starts without it. What is chosen for a list, its sort and order, is saved; which list and status the page shows lasts for one visit.

A backup is the saved document as a file, without what was removed. `read_backup` takes nothing in it on trust: a new field in the document needs its limit there. `Replica.with_backup` merges one: a catalogue game goes by its id in the catalog, one typed in by hand by its entry id, a playlist by its id and else by its name. The later change wins, and what was removed here comes back. Replacing the list, and undoing a load, go through `Replica.become`, which marks each part that differs as changed now; anything new in the document needs its own rule in it too. Damaged saved data goes to the visitor as a file before anything is saved over it; an undo puts it back only if the list has not changed since. An undo of any kind leaves alone what the visitor has done after it, which includes putting a game into a playlist (`Library.has_joined`).

A link to a list carries the whole list after `#`, a part of the address that browsers send to no server: its name, and for each game the id in the catalog, status and rating, or the fields of a game typed in by hand. Notes stay out. The page that opens it asks the server for the games by their ids and keeps the list in `App.shared`, apart from `App.library`. A link is at most 1,900 characters, so that it fits into one Discord message; that is about 500 games from the catalog. A longer list goes into a file with the same fragment in it, `{"list":"#list=…"}`: choosing that file under "Load backup" opens the address, so the list is shown as if by a link and is never merged. More than 1,000 games, or 64,000 bytes, are too much for that too, and only then the whole backup is offered. Links and files made before must stay readable: a change of the format that old pages would read wrongly needs a new number in `LINK_VERSION` and a reader for the old one.

To add a user action, add a variant to `Event`, handle it in `App.step`, and mark a form in the view with `data-event="variantName"`. The form's fields become the event's fields, and so does the button that sent it if it has a `name`. With `data-autosend` the form needs no button: it goes in a pause of typing, on leaving a field, before any other event and when the page is left. On a `<dialog>`, `data-event` names the event sent once it is closed; the `showModal` command opens it. `data-escape="variantName"` names the event of the Escape key inside a part of the page. A file field with `data-event` sends the size of the file that was chosen; the `readBackup` command then reads it. A list with `data-drop="variantName"` can be reordered by dragging: the event gets the `data-id` of the game let go and of the one it was put before or after. While a game is held, `apply` keeps the page as it is and shows the latest state afterwards. The dragged copy has the class `sortable-drag`, and the gap it would fall into has `sortable-ghost`.

What belongs to many games is in the page once: one menu for each status and one for the moves, one form that opens a card and one that removes a game. A button on a tile points at the menu with `popovertarget` and at the form with `form`, and carries the game in its `name` and `value`; `aim` in `menus.js` puts that into the menu when it opens. A menu closes when something in it is sent or the focus leaves it. A form with `data-stay` keeps its menu open, for example to show what is wrong with a name; the client closes it by moving the focus out with the `focus` command.

A cover from an address that someone typed in is loaded only for games in the visitor's own library. In a shared list its place is taken by the name, so that opening a link tells nothing to a site the author of the link has chosen.

The stage is the first screen: one game with its picture over the whole window, its name and what one does with it most often. `App.staged` chooses it: the game picked by chance, else one being played, else the first on the wall. A cover that the mouse or the keyboard points at takes its place in the browser alone; the client hears nothing of that. The wide picture is `Game.art`, which the catalog gives from artwork without the game's name, else from a screenshot. For games saved without one the page asks once after it opens and saves the answer, an empty text for "there is none". A library with up to 4 games also gets the starters, `STARTERS` in `stage.blood`. If either question fails, the page says nothing and asks again on the next visit.

The page is black and white, and colour comes from the picture behind it. `projector.js` draws that picture with WebGL and smears it into streaks while it changes and while the wall lies over it. It sets `--lamp`, for a small text that is chosen, and `--ink`, for large text; both keep their contrast whatever the picture is. Only pictures of the catalog are shown there, and `connect-src` in `site.blood` allows their address because the browser reads them outside an `img`. Without WebGL, or with one that has no graphics card behind it, the pictures fade over each other as plain images. Text on a picture needs the scrim or `--shadow-text` under it: measure its contrast again after changing either, `--text-dim` or the tone of `--lamp`.

All tiles are of one size, and `data-density` on the list makes them smaller as it grows.

What moves is found by hooks in the HTML: `[data-wall] > li` with `[data-cover]` around each cover, `[data-known]` on a tile whose game the visitor has (when it gets there, a copy of the cover flies to `[data-target]`), `[data-art]` and `[data-poster]` for the wide and the upright picture of a game, `[data-spin]` on a button whose answer is found by running through the games, `[data-swap]` for a text that another one replaces, `[data-busy]` in a message about work that is still going on, `dialog[data-from]` with the id of the tile it grows from, `[data-title]` for a name set across the whole width and `[data-number]`, with an `id`, for a number that counts. The motion modules own `style` and the attributes `data-motion-*`, so the views must not use them.

A route that waits for another server must be added with `.Worker {}`: everything else runs on one thread, where a slow answer would hold up every visitor. If it asks the catalog, it must also call `Visitors.enter`, as `ask_catalog` in `site.blood` does, so that some worker is always free.
