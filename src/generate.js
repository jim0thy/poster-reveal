// Picks the daily posters from the poster list. Used by scripts/build-puzzles.mjs and the
// tests; the browser never runs this, it only reads the finished list in src/puzzles.js.
//
// A film can be a puzzle if TMDB has a textless poster for it (no title or credits on it,
// so the poster can be shown in full at the end without giving the answer away).
// Each film is used once. No two films from the same series within SERIES_GAP days.
// Each puzzle gets a focus point: where the camera starts, zoomed in, before pulling back.

import { mulberry32, sameSeries } from "./core.js";

export const SERIES_GAP = 21;

/** Films that can be a puzzle. */
export function eligible(posters, { exclude = [] } = {}) {
  const ex = new Set(exclude);
  return posters.filter((p) => !ex.has(p.tmdb) && !p.retired && p.textless?.length);
}

/**
 * A focus point, as percentages across and down the poster. Kept away from the edges, and
 * a little above the middle, where faces usually are.
 */
export function focusFor(rand) {
  return [Math.round(28 + rand() * 44), Math.round(22 + rand() * 40)];
}

/** The puzzle for day n, given the puzzles before it, or null if no film is left. */
export function dealPuzzle(pool, earlier, n, pinned = {}) {
  const rand = mulberry32(n * 7919 + 17);
  const used = new Set(earlier.map((p) => p.tmdb));
  const recent = earlier.filter((p) => !p.skip && p.n > n - SERIES_GAP && p.n < n + SERIES_GAP);
  const byId = new Map(pool.map((p) => [p.tmdb, p]));
  const unused = pool.filter((f) => !used.has(f.tmdb));
  if (!unused.length) return null;
  const spread = unused.filter((f) => !recent.some((r) => byId.has(r.tmdb) && sameSeries(f, byId.get(r.tmdb))));
  const options = spread.length ? spread : unused; // the series gap gives way only when nothing else is left
  const film = options[Math.floor(rand() * options.length)];
  return { n, tmdb: film.tmdb, poster: pinned[film.tmdb] ?? film.textless[0], focus: focusFor(rand) };
}

/**
 * Extend the puzzle list to `count` days. Existing puzzles never change, except ones from
 * `firstEditable` on that are marked "skip": true, which are dealt again.
 */
export function extendPuzzles(existing, posters, count, { firstEditable = 1, exclude = [], pinned = {} } = {}) {
  const pool = eligible(posters, { exclude });
  const out = existing.slice();
  for (let i = 0; i < out.length; i++) {
    if (out[i].skip && out[i].n >= firstEditable) {
      const p = dealPuzzle(pool, out.filter((_, j) => j !== i && !(out[j].skip && out[j].n >= firstEditable)), out[i].n, pinned);
      if (p) out[i] = p;
    }
  }
  while (out.length < count) {
    const n = out.length + 1;
    const p = dealPuzzle(pool, out, n, pinned);
    if (!p) break;
    out.push(p);
  }
  return out;
}

/** Practice puzzles for before launch, from films no daily puzzle uses yet. */
export function buildPreviews(puzzles, posters, count = 7, { exclude = [], pinned = {} } = {}) {
  const pool = eligible(posters, { exclude });
  const out = [];
  for (let k = 1; k <= count; k++) {
    const p = dealPuzzle(pool, [...puzzles, ...out], -k, pinned);
    if (!p) break;
    out.push(p);
  }
  return out;
}
