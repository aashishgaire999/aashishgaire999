// Usage:
//   GH_TOKEN=... node scripts/update.mjs                 fetch live data and render
//   node scripts/update.mjs --fixture test/fixture.json  render sample data into preview/
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchWeather, minnesotaDate, renderBanner } from "./banner.mjs";
import { fetchCodyza, fillNumbers } from "./codyza.mjs";
import { fetchProfile } from "./github.mjs";
import { buildModel } from "./model.mjs";
import { renderProfile } from "./render.mjs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("config/profile.json", root), "utf8"));
const fixtureIndex = process.argv.indexOf("--fixture");

let raw;
let outDir;
if (fixtureIndex !== -1) {
  // Sample data never lands in assets/, so a preview cannot be mistaken for real stats.
  raw = JSON.parse(readFileSync(process.argv[fixtureIndex + 1], "utf8"));
  outDir = new URL("preview/", root);
} else {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN to fetch live data, or pass --fixture <file>.");
  raw = await fetchProfile(config.username, token);
  outDir = new URL("assets/", root);
  mkdirSync(new URL("data/", root), { recursive: true });
}

const model = buildModel(raw, config);
mkdirSync(outDir, { recursive: true });
for (const theme of ["dark", "light"]) {
  writeFileSync(new URL(`profile-${theme}.svg`, outDir), renderProfile(model, theme));
}
const weather = fixtureIndex === -1 ? await fetchWeather() : null;
const banner = { name: model.name, line: config.tagline, route: config.route, date: minnesotaDate(), weather };
for (const theme of ["dark", "light"]) {
  for (const size of ["wide", "phone"]) {
    writeFileSync(new URL(`banner-${size}-${theme}.svg`, outDir), renderBanner({ ...banner, theme, size }));
  }
}
if (fixtureIndex === -1) {
  const readme = new URL("README.md", root);
  writeFileSync(readme, fillNumbers(readFileSync(readme, "utf8"), await fetchCodyza()));
  const { calendar, ...summary } = model;
  writeFileSync(new URL("data/profile.json", root), JSON.stringify(summary, null, 2) + "\n");
  // One [date, count] pair per day. ashishgaire.com draws its contribution graph from this.
  const days = calendar.flatMap((week) => week.contributionDays.map((d) => [d.date, d.contributionCount]));
  writeFileSync(
    new URL("data/calendar.json", root),
    JSON.stringify({ refreshedAt: model.refreshedAt, total: model.contributions.total, days }) + "\n",
  );
}
console.log(`Rendered ${model.login}: ${model.contributions.total} contributions → ${outDir.pathname}`);
