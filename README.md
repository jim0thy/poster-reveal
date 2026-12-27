# Poster Reveal: a daily film poster puzzle

Every day there's one film poster, with its title and credits taken off. It starts up close, out of focus and in black and white. Each wrong guess or skip pulls the camera back and sharpens the picture. Name the film in six guesses.

It uses the same films as [Missing Movie Vowels](https://github.com/jim0thy/movie-missing-vowels) and [Cast Wall](https://github.com/jim0thy/cast-wall), with posters from [TMDB](https://www.themoviedb.org/).

## How to play

- **Six guesses.** Type a film and pick it from the suggestions (they come from every film in the game, so they give nothing away). Spaces, capitals, punctuation, a leading "The" and small typos don't matter. A title that isn't a film in the game, or one you've already tried, costs nothing.
- **Each miss pulls back.** There are six looks: from a tight, blurred, black-and-white close-up to the whole poster. Skip to see the next look without guessing.
- **Clues.** The year appears after 2 misses and the top-billed actor after 4.
- **Right series.** Another film from the same series counts as a miss, but shows in yellow.
- **Sharing.** 🟩 got it, 🟨 right series, 🟥 wrong, ⬜ skipped, ⬛ not needed.
- **Same poster for everyone**, new at 9pm local time. Progress is saved in `localStorage`.
- **Before launch** (and if the puzzles ever run out), the game plays a practice poster from `src/previews.js`, using films no daily puzzle uses.

## Run locally

```sh
npm start          # serves on http://localhost:3000
npm test
```

`npm test` checks the rules and the data, and needs nothing installed. `npm run test:browser` plays the real page in desktop Chrome, Android Chrome and iPhone Safari (once first: `npm install && npx playwright install`). The browser tests are in `e2e/`; they never touch the internet.

Both run on every pull request and every change to `main` (`.github/workflows/test.yml`). With Settings → Pages → Source set to "GitHub Actions", the site is only published if they pass.

After changing any site file, run `npm run stamp` so browsers don't mix old and new files (`npm test` fails if you forget).

## How the puzzles are made

- `scripts/fetch-posters.mjs` reads the Missing Vowels film list and stores, for each film, up to 3 **textless** posters from TMDB (posters tagged "No Language", so there's no title on them), the main poster, the top-billed actor and the director, in `src/posters.js`. Only new films are fetched.
- `scripts/build-puzzles.mjs` keeps `src/puzzles.js` 4 weeks ahead and writes [PUZZLES.md](PUZZLES.md), a list of upcoming posters with links. It also writes `src/previews.js` and `src/answers.js`, the slim film list the browser uses.
- Only films with a textless poster are used, each once. Films from the same series are kept at least 3 weeks apart. Each puzzle has a focus point (where the camera starts), picked at random a little above the middle, where faces usually are.

**Puzzles are append-only.** To pull an upcoming puzzle (say the "textless" poster still has the title on it, or the focus point is on a blank patch), add `"skip": true` to it in `src/puzzles.js`; the next build replaces it (only puzzles at least 2 days ahead). To keep a film out for good, add it to `EXCLUDE` in `src/overrides.js`; to choose a different textless poster, add it to `PINNED`.

Puzzle #1 is `LAUNCH` in `src/core.js`. The six looks (zoom, blur, colour) are `STAGES`, also in `src/core.js`.

## Updating

`.github/workflows/update-puzzles.yml` runs every Monday (and by hand from the Actions tab). On the first Monday of each month it also checks again for films that had no textless poster. It needs a repository secret called `TMDB_TOKEN` holding your TMDB API Read Access Token (Settings → Secrets and variables → Actions).

To run it locally:

```sh
TMDB_TOKEN=your_read_access_token npm run fetch-posters
npm run build-puzzles
npm run stamp
npm test
```

Behind an HTTPS proxy, run with `NODE_USE_ENV_PROXY=1`.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## Design

The game uses the shared Auditorium design system ([specimen](https://jim0thy.com/ds/), [source](https://github.com/jim0thy/jim0thy.github.io/tree/master/ds)). `auditorium.css` is a copy of it; `npm run sync-style` updates the copy. Keep `style.css` to this game's own screen and wordmark moment.
