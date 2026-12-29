// The tiles of a list, which can be thousands.

/**
 * Makes the tiles of a list those of `next`, in its order; what is in them follows later. Idiomorph would look for each
 * new tile among all old ones and import it, which takes many seconds when a backup exchanges thousands: `importNode`
 * needs 2 ms for a tile in Chromium, `cloneNode` a hundredth of that.
 */
export function exchangeTiles(list, next) {
  const tiles = new Map([...list.children].map((tile) => [tile.id, tile]));
  const wanted = [...next.children].map((tile) => tiles.get(tile.id) ?? tile.cloneNode(true));
  const staying = new Set(wanted);
  for (const tile of tiles.values()) if (!staying.has(tile)) tile.remove();
  const settled = longestRun(wanted, new Map([...list.children].map((tile, at) => [tile, at])));
  const focused = document.activeElement;
  let place = null;
  for (const tile of wanted.reverse()) {
    if (!settled.has(tile)) {
      // A tile that is moved keeps the focus and what it plays, where the browser can do that.
      if (tile.isConnected && list.moveBefore) list.moveBefore(tile, place);
      else list.insertBefore(tile, place);
    }
    place = tile;
  }
  if (list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

/** The most tiles that can stay where they are: `places` says where each one is now, and new ones are not in it. */
function longestRun(tiles, places) {
  // `ends[n]` ends the run of n + 1 tiles whose last place is the first possible.
  const ends = [];
  const before = new Map();
  for (const tile of tiles) {
    const place = places.get(tile);
    if (place === undefined) continue;
    let [from, to] = [0, ends.length];
    while (from < to) {
      const middle = (from + to) >> 1;
      if (places.get(ends[middle]) < place) from = middle + 1;
      else to = middle;
    }
    before.set(tile, ends[from - 1]);
    ends[from] = tile;
  }
  const run = new Set();
  for (let tile = ends.at(-1); tile; tile = before.get(tile)) run.add(tile);
  return run;
}
