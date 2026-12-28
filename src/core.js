// Pure game logic shared by the browser app, the scripts and the tests.

/** Puzzle #1. Puzzles are built ahead from this date; change it only before launch. */
export const LAUNCH = "2026-12-15";

/** Each day's puzzle starts at 9pm the evening before, in the player's local time. */
export const RESET_HOUR = 21;

const DAY_MS = 86400000;

/** Strip accents: "Léon" -> "Leon". */
export function stripAccents(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Local calendar date as "YYYY-MM-DD". */
export function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The date of the puzzle being played at a given moment: from 9pm onwards, it's tomorrow's. */
export function puzzleDateKey(now = new Date()) {
  if (now.getHours() < RESET_HOUR) return dateKey(now);
  return dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

/** Milliseconds until the next puzzle starts (the next local 9pm). */
export function msUntilNextPuzzle(now = new Date()) {
  let next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), RESET_HOUR);
  if (next <= now) next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, RESET_HOUR);
  return next - now;
}

const utc = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Puzzle number for a "YYYY-MM-DD" date: 1 on launch day, increasing by one each day. */
export function dayNumber(key, launch = LAUNCH) {
  return Math.round((utc(key) - utc(launch)) / DAY_MS) + 1;
}

/** The "YYYY-MM-DD" date of puzzle n. */
export function dateOfPuzzle(n, launch = LAUNCH) {
  return new Date(utc(launch) + (n - 1) * DAY_MS).toISOString().slice(0, 10);
}

/** Small seeded PRNG (mulberry32), so everyone gets the same puzzle on the same day. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A rough series name from a title, as a backstop for series TMDB splits into separate
 * collections: "Toy Story 4", "Spider-Man: No Way Home" -> "toystory", "spiderman".
 * (Same as Missing Vowels.)
 */
export function seriesName(title) {
  return stripAccents(title)
    .toLowerCase()
    .replace(/^the\s+/, "")
    .split(":")[0]
    .replace(/\s+(part|chapter|vol\.?|volume)?\s*([0-9]+|[ivx]+)$/, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Whether two films are from the same series (TMDB collection, or the same title stem). */
export function sameSeries(a, b) {
  if (a.tmdb === b.tmdb) return false;
  if (a.collection && a.collection === b.collection) return true;
  return seriesName(a.title) === seriesName(b.title);
}

// ---------- answers ----------

/**
 * Canonical forms for comparing film titles (as in Missing Vowels and Cast Wall): capitals,
 * accents and punctuation don't matter, "&" reads as "and", hyphens and slashes may be
 * typed as nothing or as a space, a leading "The" is optional and Roman numerals read as
 * numbers ("Rocky II" = "rocky 2").
 */
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
export function answerForms(s) {
  const base = stripAccents(s).toLowerCase().replace(/\s*[&+]\s*/g, " and ");
  const tidy = (t) => t.replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim()
    .replace(/^the /, "")
    .split(" ").map((w) => ROMAN[w] ?? w).join(" ");
  return [...new Set([tidy(base.replace(/[-\/]/g, "")), tidy(base.replace(/[-\/]/g, " "))])];
}

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Typos allowed for a title of this length (spaces ignored): none for short titles. */
const slack = (len) => (len < 5 ? 0 : len < 10 ? 1 : 2);
const digits = (s) => s.replace(/\D/g, "");

/** Whether a typed guess names this film (its title or any alternative title). */
export function titleMatches(guess, film, { exact = false } = {}) {
  const gs = answerForms(guess).filter(Boolean);
  if (!gs.length) return false;
  for (const t of [film.title, ...(film.alts ?? [])]) for (const a of answerForms(t)) for (const g of gs) {
    if (a === g) return true;
    if (exact) continue;
    const [x, y] = [a.replace(/ /g, ""), g.replace(/ /g, "")];
    if (digits(x) !== digits(y)) continue; // "Rocky 2" is never "Rocky 4"
    if (levenshtein(x, y) <= slack(x.length)) return true;
  }
  return false;
}

/**
 * The known film a typed guess names, or null. An exact title wins (so "Aliens" is never
 * read as a typo for "Alien"); otherwise the answer is checked for typos first, then the
 * rest of the list.
 */
export function identifyFilm(guess, answer, films) {
  if (!guess.trim()) return null;
  if (titleMatches(guess, answer, { exact: true })) return answer;
  const exact = films.find((f) => titleMatches(guess, f, { exact: true }));
  if (exact) return exact;
  if (titleMatches(guess, answer)) return answer;
  return films.find((f) => titleMatches(guess, f)) ?? null;
}

// ---------- the game ----------

/** Six guesses. Each miss (or skip) pulls the camera back and sharpens the focus. */
export const MAX_GUESSES = 6;

/**
 * How the poster looks before each guess. zoom: how far in the camera starts (1 = the
 * whole poster); blur: as a fraction of the frame's width; grey: 1 = black and white.
 * The last row is the poster in full, shown once the game is over.
 */
export const STAGES = [
  { zoom: 5.2, blur: 0.035, grey: 1 },
  { zoom: 3.6, blur: 0.024, grey: 0.85 },
  { zoom: 2.6, blur: 0.015, grey: 0.45 },
  { zoom: 1.85, blur: 0.008, grey: 0 },
  { zoom: 1.35, blur: 0.0035, grey: 0 },
  { zoom: 1, blur: 0.0015, grey: 0 },
  { zoom: 1, blur: 0, grey: 0 },
];

/** Clues that appear after a number of misses. */
export const CLUES = [
  { after: 2, kind: "year", label: "Released" },
  { after: 4, kind: "lead", label: "Starring" },
];

export function newGame() {
  return { guesses: [], solved: false, finished: false };
}

export const misses = (game) => game.guesses.filter((g) => g.result !== "right").length;

/** Which row of STAGES to show. */
export function stageOf(game) {
  return game.finished ? STAGES.length - 1 : Math.min(misses(game), MAX_GUESSES - 1);
}

/** The clues showing now: [{ kind, label, value }]. */
export function cluesShown(game, answer) {
  return CLUES.filter((c) => game.finished || misses(game) >= c.after)
    .map((c) => ({ ...c, value: answer[c.kind] }))
    .filter((c) => c.value);
}

/**
 * Make a guess (an empty one is a skip). Returns { game, result, film } where result is
 *   "right", "series" (another film from the same series: a miss, but a useful one),
 *   "wrong", "skip", "unknown" (not a film in the game: costs nothing) or "repeat"
 *   (already guessed: costs nothing). Doesn't change the game passed in.
 */
export function makeGuess(answer, game, text, films) {
  if (game.finished) return { game, result: "ignored", film: null };
  const typed = text.trim();
  let entry;
  if (!typed) entry = { text: "", tmdb: null, result: "skip" };
  else {
    const film = identifyFilm(typed, answer, films);
    if (!film) return { game, result: "unknown", film: null };
    if (game.guesses.some((g) => g.tmdb === film.tmdb)) return { game, result: "repeat", film };
    const result = film.tmdb === answer.tmdb ? "right" : sameSeries(film, answer) ? "series" : "wrong";
    entry = { text: typed, tmdb: film.tmdb, result };
  }
  const g = { ...game, guesses: [...game.guesses, entry] };
  if (entry.result === "right") g.solved = true;
  if (g.solved || g.guesses.length >= MAX_GUESSES) g.finished = true;
  return { game: g, result: entry.result, film: entry.tmdb ? films.find((f) => f.tmdb === entry.tmdb) ?? answer : null };
}

/** Score: 6 for a first-guess win down to 1 for a last-guess win, 0 for a miss. */
export function score(game) {
  return game.solved ? MAX_GUESSES + 1 - game.guesses.length : 0;
}

/** One square per guess, in order, for the share text and the results strip. */
export const MARK = { right: "🟩", series: "🟨", wrong: "🟥", skip: "⬜", unused: "⬛" };

export function shareText(game, label, url = "") {
  const marks = [...game.guesses.map((g) => MARK[g.result]), ...Array(MAX_GUESSES - game.guesses.length).fill(MARK.unused)].join("");
  const head = `Poster Reveal ${label}  ${game.solved ? `${game.guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`}`;
  return [head, `🎞 ${marks}`, url].filter(Boolean).join("\n");
}

// ---------- autocomplete ----------

/**
 * British and American spellings read as the same word, so "colour" matches "color" and
 * "licence" matches "license", whichever the title uses. Only for comparing, never shown.
 * An unfinished "colou" works too, for suggestions as you type. (Same in every game.)
 */
const SPELLINGS = [
  [/(colo|favo|neighbo|hono|humo|rumo|labo|harbo|armo|savio|behavio|flavo|glamo|vapo|parlo|endeavo|odo|vigo|valo|splendo|savo|clamo|tumo)u(?=r|$)/g, "$1"],
  [/\b(theat|cent|fib|lit|(?:kilo|centi|milli)?met|somb|spect|calib|sab|lust)re(s?)\b/g, "$1er$2"],
  [/crystall?i[sz](?=e|i|a)/g, "crystaliz"],
  [/(apolog|real|organ|recogn|critic|equal|galvan|hypnot|mesmer|woman|civil|terror|vandal|normal|special|memor|fantas|idol|immortal|agon|sympath|harmon|modern|polar|pulver|demon|author|final|summar|emphas|monopol|victim|scandal|visual|global|legal|optim|minim|maxim|util|social|energ|colon|traumat|tantal|neutral|mobil|patron|revolution)is(?=e|i|a)/g, "$1iz"],
  [/(anal|paral|catal)ys(?=e|i)/g, "$1yz"],
  [/jewellery/g, "jewelry"],
  [/(travel|cancel|marvel|level|label|model|signal|rival|duel|fuel|jewel|tunnel|counsel|quarrel|total|shovel|channel|panel)l(?=ed|ing|er|or|ous)/g, "$1"],
  [/\b(lic|def|off|pret)ence/g, "$1ense"],
  [/\bpractis/g, "practic"], [/fulfill?/g, "fulfil"], [/skillful/g, "skilful"], [/judgement/g, "judgment"],
  [/\bgrey/g, "gray"], [/\bmum(s?)\b/g, "mom$1"], [/pyjama/g, "pajama"], [/\btyre/g, "tire"],
  [/\bcos(?=y|ie)/g, "coz"], [/\bcheque/g, "check"], [/\bkerb/g, "curb"], [/plough/g, "plow"],
  [/aluminium/g, "aluminum"], [/aeroplane/g, "airplane"], [/moustache/g, "mustache"],
  [/doughnut/g, "donut"], [/sulph/g, "sulf"], [/\bsceptic/g, "skeptic"], [/manoeuvre/g, "maneuver"],
  [/catalogue/g, "catalog"], [/\bprogramme(s?)\b/g, "program$1"], [/\baxe\b/g, "ax"], [/\bwhisky/g, "whiskey"],
];
export const oneSpelling = (s) => SPELLINGS.reduce((t, [from, to]) => t.replace(from, to), s.toLowerCase());

const plain = (s) => oneSpelling(stripAccents(s).toLowerCase().replace(/\s*[&+]\s*/g, " and ").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim());

/**
 * Titles to suggest while typing a film name, from every film in the list (so the list
 * itself gives nothing away). Best first: titles that start with what's typed (with or
 * without "The"), then a word that starts with it, then anywhere in the title.
 * Returns [{ tmdb, title, year }], where title is the name that matched (an alternative
 * title if that's what was typed). (Same as Cast Wall.)
 */
export function suggestFilms(query, films, limit = 6) {
  const q = plain(query);
  if (q.length < 2) return [];
  const best = new Map();
  for (const f of films) {
    for (const name of [f.title, ...(f.alts ?? [])]) {
      const p = plain(name);
      const rank = p.startsWith(q) || p.replace(/^the /, "").startsWith(q) ? 0
        : p.split(" ").some((w) => w.startsWith(q)) ? 1
        : q.length >= 3 && p.includes(q) ? 2 : -1;
      if (rank < 0) continue;
      const cur = best.get(f.tmdb);
      if (!cur || rank < cur.rank) best.set(f.tmdb, { rank, tmdb: f.tmdb, title: name, year: f.year });
    }
  }
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank || a.title.length - b.title.length || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map(({ rank, ...s }) => s);
}
