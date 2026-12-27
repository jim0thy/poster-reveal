// Plays the game the way a player does, on the real poster for the day.
import { test, expect, open, share, expectFits } from "./helpers.mjs";
import { PUZZLES } from "../src/puzzles.js";
import { FILMS } from "../src/answers.js";
import { dayNumber, dateOfPuzzle, sameSeries, identifyFilm, STAGES } from "../src/core.js";

const DAY = "2026-12-28";
const NOON = `${DAY}T12:00:00Z`;
const n = dayNumber(DAY);
const puzzle = PUZZLES.find((p) => p.n === n);
const answer = FILMS.find((f) => f.tmdb === puzzle.tmdb);
// Six films that are plainly wrong, by titles that name exactly one film.
const wrong = FILMS.filter((f) => f !== answer && !sameSeries(f, answer) && identifyFilm(f.title, answer, FILMS) === f).slice(0, 6);

const start = (page) => page.getByRole("button", { name: "Start today's poster" }).click();
const guess = async (page, text) => {
  await page.locator("#guess").fill(text);
  await page.getByRole("button", { name: "Guess", exact: true }).click();
};
const skip = (page) => page.getByRole("button", { name: "Skip" }).click();
const toast = (page) => page.locator("#toast");
const zoom = (page) => page.locator("#poster").evaluate((img) => Number(img.style.transform.match(/scale\((.*)\)/)[1]));

test("right first time", async ({ page }) => {
  await open(page, NOON);
  await expect(page.locator("#puzzle-label")).toHaveText(`#${n}`);
  await start(page);
  await expect(page.locator("#take")).toHaveText("Take 1 of 6");
  await expect(page.locator("#poster")).toHaveClass(/ready/);
  await expect(page.locator("#results")).toBeHidden();
  await expectFits(page);
  await guess(page, answer.title);
  await expect(page.locator("#verdict")).toHaveText("First take.");
  await expect(page.locator("#score")).toHaveText("1");
  await expect(page.locator("#film-title")).toHaveText(answer.title);
  await expect(page.locator("#guess-form")).toBeHidden();
  expect(await zoom(page)).toBe(1);
  await expectFits(page);
  const lines = (await share(page)).split("\n");
  expect(lines.slice(0, 2)).toEqual([`Poster Reveal #${n}  1/6`, "🎞 🟩⬛⬛⬛⬛⬛"]);
  expect(lines[2]).toMatch(/\/poster-reveal\/$/);
});

test("each miss pulls the camera back, clues open after 2 and 4, and six misses end it", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  const open_ = page.locator("#clues .hint.open");
  for (let i = 0; i < 6; i++) {
    await expect(page.locator("#take")).toHaveText(`Take ${i + 1} of 6`);
    expect(await zoom(page)).toBe(STAGES[i].zoom);
    await expect(open_).toHaveCount(i < 2 ? 0 : i < 4 || !answer.lead ? 1 : 2);
    if (i === 1) await skip(page);
    else await guess(page, wrong[i].title);
  }
  await expect(page.locator("#verdict")).toHaveText("Out of takes. It was this one.");
  await expect(page.locator("#score")).toHaveText("X");
  await expect(page.locator("#film-title")).toHaveText(answer.title);
  expect((await share(page)).split("\n").slice(0, 2)).toEqual([`Poster Reveal #${n}  X/6`, "🎞 🟥⬜🟥🟥🟥🟥"]);
});

test("the clues are the film's year and star", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  for (let i = 0; i < 4; i++) {
    await skip(page);
    await expect(page.locator("#take")).toHaveText(`Take ${i + 2} of 6`);
  }
  await expect(page.locator("#clues .v").first()).toHaveText(String(answer.year));
  if (answer.lead) await expect(page.locator("#clues .v").nth(1)).toHaveText(answer.lead);
});

test("films that aren't in the game and repeats are free", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  await guess(page, "zzzz qqqq xxxx");
  await expect(toast(page)).toHaveText("That's not a film in the game. Pick one from the suggestions.");
  await expect(page.locator("#take")).toHaveText("Take 1 of 6");
  await guess(page, wrong[0].title);
  await expect(toast(page)).toHaveText("Not that one. 5 guesses left.");
  await guess(page, wrong[0].title);
  await expect(toast(page)).toHaveText(`You've already guessed ${wrong[0].title}.`);
  await expect(page.locator("#take")).toHaveText("Take 2 of 6");
});

test("another film from the same series shows up in yellow", async ({ page }) => {
  // The first puzzle whose film has a sequel (or a prequel) in the game.
  let found;
  for (const p of PUZZLES) {
    const film = FILMS.find((f) => f.tmdb === p.tmdb);
    const other = FILMS.find((f) => sameSeries(f, film) && identifyFilm(f.title, film, FILMS) === f);
    if (other && !p.skip) { found = { p, other }; break; }
  }
  await open(page, `${dateOfPuzzle(found.p.n)}T12:00:00Z`);
  await start(page);
  await guess(page, found.other.title);
  await expect(toast(page)).toHaveText("Right series, wrong film. Pulling back…");
  await expect(page.locator("#strip li").first()).toHaveClass("near");
  await expect(page.locator("#guess-list .note")).toHaveText("Right series");
});

test("suggestions fill in a film, by tap or by keyboard", async ({ page, isMobile }) => {
  await open(page, NOON);
  await start(page);
  const input = page.locator("#guess");
  const options = page.locator("#suggest").getByRole("option");
  await input.pressSequentially("star");
  await expect(options.first()).toBeVisible();
  const suggested = await options.first().locator(".t").textContent();
  if (isMobile) await options.first().tap();
  else { await input.press("ArrowDown"); await input.press("Enter"); }
  await expect(input).toHaveValue(suggested);
  await expect(page.locator("#suggest")).toBeHidden();
  await expect(page.locator("#take")).toHaveText("Take 1 of 6"); // filled in, not yet guessed
});

test("a refresh keeps your guesses", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  await guess(page, wrong[0].title);
  await expect(page.locator("#take")).toHaveText("Take 2 of 6");
  await page.reload();
  await expect(page.locator("#take")).toHaveText("Take 2 of 6");
  await expect(page.locator("#guess-list .t")).toHaveText([wrong[0].title]);
  await guess(page, answer.title);
  await expect(page.locator("#verdict")).toHaveText("Got it in 2.");
  await page.reload();
  await expect(page.locator("#verdict")).toHaveText("Got it in 2.");
});

test("at 9pm a finished game gives way to the next poster", async ({ page }) => {
  await open(page, `${DAY}T20:58:00Z`);
  await start(page);
  await guess(page, answer.title);
  await expect(page.locator("#countdown")).toHaveText(/^1m \d+s$/);
  await page.clock.fastForward(3 * 60_000);
  await expect(page.locator("#puzzle-label")).toHaveText(`#${n + 1}`);
  await expect(page.locator("#start-btn")).toBeVisible();
});

test("if the puzzles ever run out, there's a practice one", async ({ page }) => {
  await open(page, "2036-06-01T12:00:00+01:00");
  await expect(page.locator("#puzzle-label")).toHaveText("Preview");
  await expect(page.locator("#preview-note")).toContainText("today's poster isn't ready");
  await start(page);
  await expect(page.locator("#take")).toHaveText("Take 1 of 6");
});

test.describe("when TMDB is down", () => {
  test.use({ allowErrors: true });
  test("the player is told the poster didn't load", async ({ page }) => {
    await page.route("https://image.tmdb.org/**", (route) => route.abort());
    await open(page, NOON);
    await start(page);
    await expect(page.locator("#poster-wait")).toHaveText("The poster didn't load. Try refreshing.");
  });
});
