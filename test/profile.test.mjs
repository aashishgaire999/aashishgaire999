import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildModel, languageTotals, streaks } from "../scripts/model.mjs";
import { describeObservation, describeWeather, fetchWeather, latestObservation, minnesotaDate, renderBanner } from "../scripts/banner.mjs";
import { fillNumbers, parseCodyza } from "../scripts/codyza.mjs";
import { heatLevels, renderProfile, wrap } from "../scripts/render.mjs";

const fixture = JSON.parse(readFileSync(new URL("fixture.json", import.meta.url), "utf8"));
const config = JSON.parse(readFileSync(new URL("../config/profile.json", import.meta.url), "utf8"));
const day = (date, contributionCount) => ({ date, contributionCount });

test("streaks ignore an empty today but break on an empty yesterday", () => {
  const days = [day("2026-10-06", 1), day("2026-10-07", 2), day("2026-10-08", 0), day("2026-10-09", 3), day("2026-10-10", 0)];
  assert.deepEqual(streaks(days, "2026-10-10"), { current: 1, longest: 2 });
  assert.deepEqual(streaks(days.slice(0, 3), "2026-10-08"), { current: 2, longest: 2 });
});

test("language shares sum to 100 and sort by size", () => {
  const repo = (edges) => ({ languages: { edges } });
  const langs = languageTotals([
    repo([{ size: 30, node: { name: "Go", color: "#00ADD8" } }]),
    repo([{ size: 70, node: { name: "Go", color: "#00ADD8" } }, { size: 100, node: { name: "Rust", color: null } }]),
  ]);
  assert.deepEqual(langs.map((l) => [l.name, l.pct]), [["Go", 50], ["Rust", 50]]);
  assert.equal(langs[1].color, "#8b8b8b");
});

test("model counts only live public data and skips archived repos", () => {
  const m = buildModel(fixture, config);
  assert.equal(m.contributions.total, fixture.user.contributionsCollection.contributionCalendar.totalContributions);
  assert.ok(!m.topRepos.some((r) => r.name === "sample-archived"));
  assert.ok(!m.topRepos.some((r) => r.name === "aashishgaire999"));
  assert.equal(m.topRepos[0].name, "sample-repo-one");
  assert.deepEqual(m.mergedPullRequests.repos.map((r) => [r.repo, r.count]), [["sample-org/sample-lib", 2], ["other/docs", 1]]);
});

test("wrap truncates with an ellipsis", () => {
  assert.deepEqual(wrap("aa bb cc dd", 5, 2), ["aa bb", "cc dd"]);
  assert.deepEqual(wrap("aa bb cc dd ee", 5, 2), ["aa bb", "cc d…"]);
  assert.deepEqual(wrap("aaaa b cccc", 5, 1), ["aaaa…"]);
});

test("heat levels map zero to 0 and the busiest days to 4", () => {
  const level = heatLevels([1, 2, 3, 4, 10].map((c, i) => day(`d${i}`, c)));
  assert.equal(level(0), 0);
  assert.equal(level(1), 1);
  assert.equal(level(10), 4);
});

test("render escapes text and omits empty sections", () => {
  const m = buildModel(fixture, { ...config, displayName: "A <b> & C" });
  m.mergedPullRequests = { total: 0, repos: [] };
  const svg = renderProfile(m, "dark", { embedFont: false });
  assert.match(svg, /A &lt;b&gt; &amp; C/);
  assert.doesNotMatch(svg, /Merged PRs to other projects/);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 1200 \d+"/);
});

test("weather codes pick the right sky", () => {
  assert.equal(describeWeather(0).sky, "clear");
  assert.equal(describeWeather(3).sky, "clouds");
  assert.equal(describeWeather(63).sky, "rain");
  assert.equal(describeWeather(73).sky, "snow");
  assert.equal(describeWeather(86).sky, "snow");
});

test("editions count Minnesota days, not UTC days", () => {
  assert.equal(minnesotaDate(new Date("2026-12-15T03:00:00Z")).edition, 1);
  assert.equal(minnesotaDate(new Date("2026-12-15T07:00:00Z")).edition, 2);
});

test("the banner draws without weather, and only snows when it is snowing", () => {
  const base = { name: "Ashish Gaire", line: "Line.", route: "A → B", date: minnesotaDate(new Date("2026-12-14T18:00:00Z")) };
  for (const theme of ["light", "dark"]) {
    for (const size of ["wide", "phone"]) {
      const plain = renderBanner({ ...base, weather: null, theme, size });
      assert.match(plain, /^<svg /);
      assert.doesNotMatch(plain, /°F|class="f1"|NaN|undefined/);
      const snowy = renderBanner({ ...base, weather: { tempF: 18, snowOnGround: true, ...describeWeather(73) }, theme, size });
      assert.match(snowy, /class="f1"/);
      assert.match(snowy, /18°F and snowing in Minnesota/);
    }
  }
});

test("Codyza numbers are read from the page and only touch their marker", () => {
  const page = "<span>74<!-- --> builders</span> <i>&middot;</i> <b>68</b> projects shipped";
  assert.deepEqual(parseCodyza(page), { members: 74, projects: 68 });
  assert.equal(parseCodyza("<p>down for maintenance</p>"), null);
  const readme = "a <!-- codyza -->old<!-- /codyza --> b";
  assert.equal(fillNumbers(readme, { members: 74, projects: 68 }), "a <!-- codyza -->74 members and 68 shipped projects so far<!-- /codyza --> b");
  assert.equal(fillNumbers(readme, null), readme);
});

const report = (weather, over = {}) => ({
  timestamp: new Date().toISOString(),
  temperature: { value: -3 },
  visibility: { value: 6437 },
  presentWeather: weather.map((w) => ({ weather: w })),
  cloudLayers: [{ amount: "OVC" }],
  ...over,
});

test("station reports become the right sky", () => {
  assert.equal(describeObservation(report(["snow", "fog_mist"])).words, "snowing");
  assert.equal(describeObservation(report(["rain", "thunderstorms"])).words, "stormy");
  assert.equal(describeObservation(report([])).words, "cloudy");
  assert.equal(describeObservation(report([], { cloudLayers: [{ amount: "CLR" }] })).words, "clear");
  assert.equal(describeObservation(report(["fog"], { visibility: { value: 400 } })).words, "foggy");
});

test("old or blank reports are skipped", () => {
  const good = report(["snow"]);
  const old = report([], { timestamp: "2026-01-01T00:00:00Z" });
  const blank = report([], { temperature: { value: null } });
  assert.equal(latestObservation([old, blank, good]), good);
  assert.equal(latestObservation([old, blank]), undefined);
});

test("stations win over the forecast model, which is only the backup", async (t) => {
  const model = { current: { temperature_2m: 25.8, weather_code: 3, snow_depth: 0.01 } };
  let stations = { features: [{ properties: report(["snow"]) }] };
  t.mock.method(globalThis, "fetch", async (url) => (url.includes("open-meteo") ? Response.json(model) : stations ? Response.json(stations) : new Response("", { status: 503 })));
  assert.deepEqual(await fetchWeather(), { tempF: 27, snowOnGround: true, sky: "snow", words: "snowing" });
  stations = null;
  assert.deepEqual(await fetchWeather(), { tempF: 26, snowOnGround: false, sky: "clouds", words: "cloudy" });
});
