// Loaded by main.js. Imports carry the same ?v= version so the browser never mixes
// these files with older cached copies.
const v = new URL(import.meta.url).search;
const { PUZZLES } = await import(`./puzzles.js${v}`);
const { PREVIEWS } = await import(`./previews.js${v}`);
const { FILMS } = await import(`./answers.js${v}`);
const core = await import(`./core.js${v}`);
const {
  puzzleDateKey, dayNumber, dateOfPuzzle, LAUNCH, newGame, makeGuess, stageOf, cluesShown, misses,
  shareText, msUntilNextPuzzle, suggestFilms, STAGES, CLUES, MAX_GUESSES,
} = core;

const $ = (id) => document.getElementById(id);
const STORAGE_PREFIX = "poster-reveal:";
const IMG = "https://image.tmdb.org/t/p/";
const filmById = new Map(FILMS.map((f) => [f.tmdb, f]));

// ---- today's puzzle ----
// Before launch (or if the list ever runs out) a practice puzzle is played instead, from
// films that no daily puzzle uses.
const today = puzzleDateKey();
const puzzleNo = dayNumber(today);
let puzzle = PUZZLES.find((p) => p.n === puzzleNo && !p.skip);
let label = `#${puzzleNo}`;
if (!puzzle && PREVIEWS.length) {
  puzzle = PREVIEWS[((puzzleNo % PREVIEWS.length) + PREVIEWS.length) % PREVIEWS.length];
  label = "Preview";
  const note = $("preview-note");
  const launch = new Date(`${LAUNCH}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  note.textContent = puzzleNo < 1
    ? `Preview: Poster Reveal starts properly on ${launch}. Until then there's a practice poster each day.`
    : "Preview: today's poster isn't ready, so here's a practice one.";
  note.hidden = false;
}
const answer = puzzle && filmById.get(puzzle.tmdb);
$("puzzle-label").textContent = puzzle ? label : "";

// ---- saved progress ----
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_PREFIX + today));
    if (s && s.tmdb === puzzle.tmdb && s.game) return s.game;
  } catch {}
  return newGame();
}
function save() {
  try {
    localStorage.setItem(STORAGE_PREFIX + today, JSON.stringify({ tmdb: puzzle.tmdb, started: true, game }));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX) && k !== STORAGE_PREFIX + today && !k.endsWith("reloaded-for")) localStorage.removeItem(k);
    }
  } catch {}
}
let game = puzzle ? load() : newGame();
const set = (g) => { game = g; save(); };
const started = () => { try { return !!JSON.parse(localStorage.getItem(STORAGE_PREFIX + today))?.started; } catch { return false; } };

// ---- screens ----
function show(name) {
  for (const s of ["intro", "play"]) $(`screen-${s}`).hidden = s !== name;
  document.body.dataset.screen = name;
  window.scrollTo(0, 0);
}

// ---- the poster ----
// The image is scaled about the focus point and blurred. The blur is applied before the
// scale, so it's divided by the zoom to give the blur we want on screen.
const img = $("poster");
function renderPoster() {
  const stage = STAGES[stageOf(game)];
  const w = img.parentElement.clientWidth || 300;
  img.style.transformOrigin = `${puzzle.focus[0]}% ${puzzle.focus[1]}%`;
  img.style.transform = `scale(${stage.zoom})`;
  img.style.filter = `blur(${((stage.blur * w) / stage.zoom).toFixed(2)}px) grayscale(${stage.grey})`;
  $("viewfinder").classList.toggle("done", game.finished);
  $("take").textContent = game.finished ? (game.solved ? "Got it" : "Cut") : `Take ${game.guesses.length + 1} of ${MAX_GUESSES}`;
}
function loadPoster() {
  // A small copy first, so something shows quickly on a slow connection; the blur hides it.
  img.src = `${IMG}w500${puzzle.poster}`;
  img.addEventListener("load", () => { $("poster-wait").hidden = true; img.classList.add("ready"); }, { once: true });
  img.addEventListener("error", () => { $("poster-wait").textContent = "The poster didn't load. Try refreshing."; }, { once: true });
}
// Swap to the sharp, full-size poster at the end.
function loadFullPoster() {
  const full = new Image();
  full.src = `${IMG}w780${puzzle.poster}`;
  full.decode?.().then(() => { img.src = full.src; }).catch(() => {});
}

// ---- pips, clues, guesses ----
// Guess results, in the design system's pip vocabulary (the same colours as the share grid).
const PIP = { right: "correct", series: "near", wrong: "wrong", skip: "skipped" };
function renderStrip(el) {
  el.replaceChildren();
  for (let i = 0; i < MAX_GUESSES; i++) {
    const g = game.guesses[i];
    const li = document.createElement("li");
    li.className = `${g ? PIP[g.result] : "unused"}${!g && i === game.guesses.length && !game.finished ? " current" : ""}`;
    li.setAttribute("aria-label", g ? `Guess ${i + 1}: ${g.result === "skip" ? "skipped" : g.result}` : `Guess ${i + 1}: not used`);
    el.append(li);
  }
}

function renderClues() {
  const el = $("clues");
  el.replaceChildren();
  const shown = cluesShown(game, answer);
  for (const c of CLUES) {
    const s = shown.find((x) => x.kind === c.kind);
    if (!s && !answer[c.kind]) continue;
    const li = document.createElement("li");
    li.className = s ? "hint open" : "hint";
    li.innerHTML = `<span class="k"></span><span class="v"></span>`;
    li.querySelector(".k").textContent = c.label;
    li.querySelector(".v").textContent = s ? s.value : `after ${c.after} misses`;
    el.append(li);
  }
}

function renderGuesses() {
  const el = $("guess-list");
  el.replaceChildren();
  game.guesses.forEach((g, i) => {
    if (g.result === "right") return;
    const li = document.createElement("li");
    li.className = g.result;
    const f = g.tmdb && filmById.get(g.tmdb);
    li.innerHTML = `<span class="n">${i + 1}</span><span class="t"></span><span class="note"></span>`;
    li.querySelector(".t").textContent = g.result === "skip" ? "Skipped" : f ? f.title : g.text;
    li.querySelector(".note").textContent = g.result === "series" ? "Right series" : "";
    el.append(li);
  });
}

function render() {
  renderPoster();
  renderStrip($("strip"));
  renderClues();
  renderGuesses();
  $("guess-form").hidden = game.finished;
  $("clues").hidden = game.finished; // the results say it all
  if (game.finished) renderResults();
}

function toast(text, cls = "") {
  const t = $("toast");
  t.textContent = text;
  t.className = `feedback ${cls}`;
}

// ---- guessing ----
const input = $("guess");
const pick = autocomplete(input, $("suggest"));

function guess(text) {
  const before = game.finished;
  const { game: g, result, film } = makeGuess(answer, game, text, FILMS);
  if (result === "unknown") { toast("That's not a film in the game. Pick one from the suggestions.", "bad"); return; }
  if (result === "repeat") { toast(`You've already guessed ${film.title}.`, "bad"); return; }
  if (result === "ignored") return;
  set(g);
  input.value = "";
  const left = MAX_GUESSES - game.guesses.length;
  if (result === "right") toast("");
  else if (game.finished) toast("");
  else if (result === "series") toast("Right series, wrong film. Pulling back…", "near");
  else if (result === "skip") toast(`Skipped. ${left} ${left === 1 ? "guess" : "guesses"} left.`);
  else toast(`Not that one. ${left} ${left === 1 ? "guess" : "guesses"} left.`, "bad");
  if (result !== "right" && !game.finished) {
    const vf = $("viewfinder");
    vf.classList.remove("shake"); void vf.offsetWidth; vf.classList.add("shake");
  }
  render();
  if (!before && game.finished) {
    loadFullPoster();
    setTimeout(() => $("results").scrollIntoView({ behavior: "smooth", block: "nearest" }), 900);
  } else if (!game.finished && finePointer()) input.focus({ preventScroll: true });
}

$("guess-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (pick()) return; // Enter on a highlighted suggestion fills it in first
  if (input.value.trim()) guess(input.value);
});
$("skip-btn").addEventListener("click", () => guess(""));

/**
 * Suggest titles from every film in the list as the player types. Tapping one (or
 * highlighting it with the arrow keys and pressing Enter) fills the box; Guess submits.
 * Returns a function that fills in the highlighted suggestion, if there is one.
 * (Same as Cast Wall.)
 */
function autocomplete(input, list) {
  let items = [];
  let active = -1;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const fill = (s) => { input.value = s.title; close(); input.focus({ preventScroll: true }); };
  const draw = () => {
    list.replaceChildren(...items.map((s, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", i === active);
      li.innerHTML = `<span class="t"></span> <span class="y">${s.year}</span>`;
      li.querySelector(".t").textContent = s.title;
      // pointerdown, so the box keeps focus (and the phone keyboard stays up).
      li.addEventListener("pointerdown", (e) => { e.preventDefault(); fill(s); });
      return li;
    }));
    list.hidden = !items.length;
    input.setAttribute("aria-expanded", String(!!items.length));
    if (active > -1) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => {
    toast("");
    items = suggestFilms(input.value, FILMS);
    // Already typed in full: nothing left to suggest.
    if (items.length === 1 && items[0].title.toLowerCase() === input.value.trim().toLowerCase()) items = [];
    active = -1;
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = items.length;
      active = e.key === "ArrowDown" ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
      draw();
    } else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
  return () => {
    if (list.hidden || active < 0) return false;
    fill(items[active]);
    return true;
  };
}

// ---- results ----
const filmUrl = (f) => `https://letterboxd.com/tmdb/${f.tmdb}/`;

function renderResults() {
  $("results").hidden = false;
  const n = game.guesses.length;
  $("verdict").textContent = game.solved ? (n === 1 ? "First take." : `Got it in ${n}.`) : "Out of takes. It was this one.";
  $("verdict").className = `verdict ${game.solved ? "good" : "bad"}`;
  const a = $("film-title");
  a.textContent = answer.title;
  a.href = filmUrl(answer);
  a.title = `${answer.title} on Letterboxd`;
  $("film-year").textContent = answer.year;
  $("film-credits").textContent = [answer.director && `Directed by ${answer.director}`, answer.lead && `Starring ${answer.lead}`].filter(Boolean).join(" · ");
  const thumb = $("film-poster");
  thumb.href = filmUrl(answer);
  thumb.replaceChildren();
  if (answer.poster) {
    const im = new Image();
    im.src = `${IMG}w185${answer.poster}`;
    im.alt = "";
    im.onerror = () => im.remove();
    thumb.append(im);
  }
  $("score").textContent = game.solved ? n : "X";
  startCountdown();
}

$("share-btn").addEventListener("click", async () => {
  const text = shareText(game, label, location.href.split(/[?#]/)[0]);
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text });
      return;
    }
    await navigator.clipboard.writeText(text);
    $("share-msg").textContent = "Copied to clipboard";
  } catch {
    $("share-msg").textContent = text;
  }
});

// ---- 9pm reset ----
let countdownTimer = null;
function startCountdown() {
  const update = () => {
    const ms = msUntilNextPuzzle();
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
    $("countdown").textContent = h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
  };
  update();
  clearInterval(countdownTimer);
  countdownTimer = setInterval(update, 1000);
}
// If the page stays open past 9pm before starting or after finishing, load the new poster.
setInterval(() => {
  if (puzzleDateKey() !== today && (!game.guesses.length || game.finished)) location.reload();
}, 15000);

// ---- boot ----
// On a phone, keep the keyboard down so the poster stays in view.
const finePointer = () => matchMedia("(pointer: fine)").matches;
function play() {
  if (!started()) save();
  show("play");
  render();
  // Animate changes from now on, but not the first draw.
  requestAnimationFrame(() => requestAnimationFrame(() => $("viewfinder").classList.add("animate")));
  if (!game.finished && finePointer()) input.focus({ preventScroll: true });
}
$("start-btn").addEventListener("click", play);
window.addEventListener("resize", () => { if (document.body.dataset.screen === "play") renderPoster(); });

if (!puzzle || !answer) {
  show("intro");
  const note = $("preview-note");
  note.textContent = "The first posters are on their way. Check back soon.";
  note.hidden = false;
  $("start-btn").hidden = true;
} else {
  loadPoster();
  if (game.finished) { loadFullPoster(); play(); }
  else if (started()) play();
  else show("intro");
}

// For the tests and for poking around in the console.
window.posterReveal = { puzzle, answer, get game() { return game; }, dateOfPuzzle, misses };
