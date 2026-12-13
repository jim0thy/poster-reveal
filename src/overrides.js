// Hand fixes for the poster list. Read by scripts/fetch-posters.mjs and scripts/build-puzzles.mjs.

/** TMDB film ids that should never be a puzzle (say, a "textless" poster that still shows the title). */
export const EXCLUDE = [];

/** Use this textless poster for a film instead of TMDB's top-voted one: { tmdbId: "/path.jpg" }. */
export const PINNED = {};
