import { test } from "node:test";
import assert from "node:assert/strict";
import {
  newGame, makeGuess, stageOf, cluesShown, score, shareText, identifyFilm, suggestFilms,
  dayNumber, dateOfPuzzle, puzzleDateKey, msUntilNextPuzzle, STAGES, MAX_GUESSES,
} from "../src/core.js";
import { extendPuzzles, buildPreviews, eligible, SERIES_GAP } from "../src/generate.js";
import { textlessPosters } from "../scripts/fetch-posters.mjs";
import { answersModule } from "../scripts/build-puzzles.mjs";
import { currentVersion, computeVersion } from "../scripts/stamp.mjs";
import { PUZZLES } from "../src/puzzles.js";
import { PREVIEWS } from "../src/previews.js";
import { FILMS } from "../src/answers.js";
import { POSTERS } from "../src/posters.js";

const films = [
  { tmdb: 1, title: "Alien", year: 1979, collection: 8091, lead: "Sigourney Weaver" },
  { tmdb: 2, title: "Aliens", year: 1986, collection: 8091, lead: "Sigourney Weaver" },
  { tmdb: 3, title: "The Matrix", year: 1999, lead: "Keanu Reeves" },
  { tmdb: 4, title: "Toy Story", year: 1995, lead: "Tom Hanks" },
  { tmdb: 5, title: "Toy Story 4", year: 2019, lead: "Tom Hanks" },
  { tmdb: 6, title: "Harry Potter and the Philosopher's Stone", alts: ["Harry Potter and the Sorcerer's Stone"], year: 2001 },
];
const film = (id) => films.find((f) => f.tmdb === id);
const play = (answer, ...guesses) => guesses.reduce((g, t) => makeGuess(answer, g, t, films).game, newGame());

test("a right first guess wins straight away", () => {
  const r = makeGuess(film(3), newGame(), "the matrix", films);
  assert.equal(r.result, "right");
  assert.ok(r.game.solved && r.game.finished);
  assert.equal(score(r.game), 6);
});

test("misses pull the camera back, one stage at a time", () => {
  let g = newGame();
  assert.equal(stageOf(g), 0);
  g = play(film(3), "alien", "", "toy story");
  assert.equal(stageOf(g), 3);
  assert.ok(STAGES[3].zoom < STAGES[0].zoom && STAGES[3].blur < STAGES[0].blur);
  assert.equal(STAGES.at(-1).zoom, 1);
  assert.equal(STAGES.at(-1).blur, 0);
});

test("six misses end the game and show the whole poster", () => {
  const g = play(film(3), "alien", "aliens", "toy story", "toy story 4", "", "");
  assert.ok(g.finished && !g.solved);
  assert.equal(score(g), 0);
  assert.equal(stageOf(g), STAGES.length - 1);
  assert.equal(makeGuess(film(3), g, "matrix", films).result, "ignored");
});

test("unknown films and repeats cost nothing", () => {
  let g = play(film(3), "alien");
  assert.equal(makeGuess(film(3), g, "Some Film Nobody Made", films).result, "unknown");
  const r = makeGuess(film(3), g, "Alien", films);
  assert.equal(r.result, "repeat");
  assert.equal(r.game, g);
  // Skips can repeat.
  g = play(film(3), "", "");
  assert.equal(g.guesses.length, 2);
});

test("a film from the same series is flagged", () => {
  assert.equal(makeGuess(film(1), newGame(), "Aliens", films).result, "series");
  assert.equal(makeGuess(film(5), newGame(), "Toy Story", films).result, "series");
  assert.equal(makeGuess(film(5), newGame(), "Matrix", films).result, "wrong");
});

test("exact titles beat typos, and typos of the answer count", () => {
  assert.equal(identifyFilm("Aliens", film(1), films).tmdb, 2);
  assert.equal(identifyFilm("Alien", film(2), films).tmdb, 1);
  assert.equal(identifyFilm("the matrx", film(3), films).tmdb, 3);
  assert.equal(identifyFilm("harry potter and the sorcerers stone", film(6), films).tmdb, 6);
  assert.equal(identifyFilm("toy story 3", film(4), films), null);
});

test("clues open after 2 and 4 misses", () => {
  assert.deepEqual(cluesShown(play(film(3), "alien"), film(3)), []);
  assert.deepEqual(cluesShown(play(film(3), "alien", ""), film(3)).map((c) => c.value), [1999]);
  assert.deepEqual(cluesShown(play(film(3), "alien", "", "", ""), film(3)).map((c) => c.value), [1999, "Keanu Reeves"]);
});

test("share text shows each guess in order", () => {
  const g = play(film(1), "", "Aliens", "matrix", "alien");
  assert.equal(shareText(g, "#4", "https://jim0thy.com/poster-reveal/"),
    "Poster Reveal #4  4/6\n🎞 ⬜🟨🟥🟩⬛⬛\nhttps://jim0thy.com/poster-reveal/");
  assert.equal(score(g), 3);
  const lost = play(film(3), "", "", "", "", "", "");
  assert.match(shareText(lost, "#5"), /X\/6\n🎞 ⬜⬜⬜⬜⬜⬜$/);
});

test("puzzles switch at 9pm and count from launch", () => {
  assert.equal(puzzleDateKey(new Date(2026, 11, 20, 20, 59)), "2026-12-20");
  assert.equal(puzzleDateKey(new Date(2026, 11, 20, 21, 0)), "2026-12-21");
  assert.equal(dayNumber("2026-12-21", "2026-12-21"), 1);
  assert.equal(dateOfPuzzle(11, "2026-12-21"), "2026-12-31");
  assert.equal(msUntilNextPuzzle(new Date(2026, 11, 20, 20, 0)), 3600000);
});

// ---------- building puzzles ----------

const pool = Array.from({ length: 80 }, (_, i) => ({
  tmdb: 1000 + i,
  title: i < 6 ? `Saga Part ${i + 1}` : `Film ${i} Story`,
  year: 1980 + (i % 40),
  collection: i < 6 ? 77 : undefined,
  textless: i % 5 === 4 ? [] : [`/t${i}.jpg`],
}));

test("only films with a textless poster are used, each once", () => {
  const ps = extendPuzzles([], pool, 50);
  assert.equal(ps.length, 50);
  assert.equal(new Set(ps.map((p) => p.tmdb)).size, 50);
  for (const p of ps) {
    const f = pool.find((x) => x.tmdb === p.tmdb);
    assert.ok(f.textless.length);
    assert.equal(p.poster, f.textless[0]);
    assert.ok(p.focus[0] >= 28 && p.focus[0] <= 72 && p.focus[1] >= 22 && p.focus[1] <= 62);
  }
  // Ran out: 64 eligible films.
  assert.equal(extendPuzzles([], pool, 100).length, eligible(pool).length);
});

test("films from one series are spread out", () => {
  const ps = extendPuzzles([], pool, 60);
  const saga = ps.filter((p) => p.tmdb < 1006).map((p) => p.n);
  for (let i = 1; i < saga.length; i++) assert.ok(saga[i] - saga[i - 1] >= SERIES_GAP);
});

test("puzzles are append-only; only upcoming skipped ones are dealt again", () => {
  const first = extendPuzzles([], pool, 10);
  const more = extendPuzzles(first, pool, 20);
  assert.deepEqual(more.slice(0, 10), first);
  const skipped = more.map((p) => (p.n === 3 || p.n === 15 ? { ...p, skip: true } : p));
  const rebuilt = extendPuzzles(skipped, pool, 20, { firstEditable: 10, pinned: {} });
  assert.ok(rebuilt[2].skip, "past the edit window: left alone");
  assert.ok(!rebuilt[14].skip && rebuilt[14].tmdb !== more[14].tmdb);
  assert.equal(new Set(rebuilt.filter((p) => !p.skip).map((p) => p.tmdb)).size, 19);
});

test("previews avoid the daily films", () => {
  const ps = extendPuzzles([], pool, 30);
  const pv = buildPreviews(ps, pool, 7);
  assert.equal(pv.length, 7);
  assert.deepEqual(pv.map((p) => p.n), [-1, -2, -3, -4, -5, -6, -7]);
  for (const p of pv) assert.ok(!ps.some((d) => d.tmdb === p.tmdb));
});

test("pinned posters replace TMDB's choice", () => {
  const ps = extendPuzzles([], pool, 5, { pinned: Object.fromEntries(pool.map((f) => [f.tmdb, "/pinned.jpg"])) });
  assert.ok(ps.every((p) => p.poster === "/pinned.jpg"));
});

test("textless posters: no language, portrait, big enough, best voted first", () => {
  const base = { width: 1000, aspect_ratio: 0.667, vote_average: 5, vote_count: 2 };
  const got = textlessPosters([
    { ...base, file_path: "/en.jpg", iso_639_1: "en" },
    { ...base, file_path: "/small.jpg", iso_639_1: null, width: 300 },
    { ...base, file_path: "/wide.jpg", iso_639_1: null, aspect_ratio: 1.78 },
    { ...base, file_path: "/ok.jpg", iso_639_1: null },
    { ...base, file_path: "/best.jpg", iso_639_1: "xx", vote_average: 6 },
  ]);
  assert.deepEqual(got, ["/best.jpg", "/ok.jpg"]);
});

test("the browser's film list keeps what the game needs", () => {
  const src = answersModule([{ tmdb: 1, title: "A", year: 2000, poster: "/p.jpg", textless: ["/t.jpg"], lead: "X", director: "Y", collection: 9 }]);
  assert.match(src, /"lead":"X"/);
  assert.doesNotMatch(src, /textless/);
});

// ---------- the shipped data ----------

test("every puzzle and preview has its film and a textless poster", () => {
  const ids = new Set(FILMS.map((f) => f.tmdb));
  const byId = new Map(POSTERS.map((p) => [p.tmdb, p]));
  PUZZLES.forEach((p, i) => assert.equal(p.n, i + 1, "puzzles are numbered in order"));
  for (const p of [...PUZZLES, ...PREVIEWS]) {
    assert.ok(ids.has(p.tmdb), `film ${p.tmdb} is in answers.js`);
    assert.ok(p.poster && Array.isArray(p.focus));
    if (byId.has(p.tmdb)) assert.ok(byId.get(p.tmdb).textless.length);
  }
  const used = PUZZLES.filter((p) => !p.skip).map((p) => p.tmdb);
  assert.equal(new Set(used).size, used.length, "no film is used twice");
});

test("autocomplete suggests film titles, best matches first", () => {
  assert.deepEqual(suggestFilms("a", films), []);
  assert.deepEqual(suggestFilms("alie", films).map((s) => s.tmdb), [1, 2]);
  assert.equal(suggestFilms("sorcerer", films)[0].title, "Harry Potter and the Sorcerer's Stone");
  assert.deepEqual(suggestFilms("toy", films).map((s) => s.tmdb), [4, 5]);
});

test("the release version is up to date (run `npm run stamp`)", async () => {
  const v = await computeVersion();
  const cur = await currentVersion();
  assert.equal(cur.html, v);
  assert.equal(cur.js, v);
  assert.equal(cur.css, v);
});

test("six guesses, seven looks", () => {
  assert.equal(MAX_GUESSES, 6);
  assert.equal(STAGES.length, MAX_GUESSES + 1);
});

test("suggestions: British and American spellings find the same film, even half typed", () => {
  const list = [{ tmdb: 1, title: "The Color Purple", year: 1985 }, { tmdb: 2, title: "The Favourite", year: 2018 }, { tmdb: 3, title: "The Equalizer", year: 2014 }];
  for (const q of ["the colo", "the colou", "the colour", "the colour pur", "the color pur"]) assert.deepEqual(suggestFilms(q, list).map((s) => s.title), ["The Color Purple"], q);
  assert.equal(suggestFilms("the favorite", list)[0].title, "The Favourite");
  assert.equal(suggestFilms("the equaliser", list)[0].title, "The Equalizer");
  const totoro = FILMS.find((f) => f.tmdb === 8392);
  assert.equal(totoro.title, "My Neighbour Totoro");
  assert.equal(suggestFilms("my neighbour", FILMS)[0].title, "My Neighbour Totoro");
});
