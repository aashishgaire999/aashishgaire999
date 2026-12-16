// The profile banner: the Minnesota postcard from ashishgaire.com, redrawn once a day.
// Light mode gets the day scene, dark mode the night one. The weather is the real one.
import { readFileSync } from "node:fs";

const ZONE = "America/Chicago";
const FIRST_EDITION = "2026-12-14";

const PALETTES = {
  light: { skyTop: "#86BFE6", skyLow: "#DCEEF8", far: "#A3BBCB", mid: "#7193A6", near: "#3F5B48", pine: "#2D4A3B", lake: "#A9D0E8", light: "#FFF5D8", cabin: "#9A4E3C", window: "#CFE3EF", ink: "#0F1B2D", soft: "#24344C", caption: "#F4F1EA" },
  dark: { skyTop: "#0B1530", skyLow: "#24325C", far: "#1D2B4E", mid: "#152142", near: "#0D1631", pine: "#08101F", lake: "#2A3D70", light: "#F2EDDF", cabin: "#2A2F52", window: "#FFC877", ink: "#F4F1EA", soft: "#C9D3E6", caption: "#C9D3E6" },
};
// With real snow on the ground the hills turn white.
const WINTER = {
  light: { far: "#C3D2DF", mid: "#DCE6EE", near: "#F6F9FB", lake: "#B9D6E8", caption: "#24344C" },
  dark: { far: "#2B3B63", mid: "#3A4C77", near: "#4A5D8A", lake: "#22325C", caption: "#F4F1EA" },
};

const SIZES = {
  wide: { W: 1200, H: 400, x: 56, name: 100, nameY: 142, textEnd: 610, line: 28, lineY: 192, route: 18, routeY: 230, cap: 16, pines: 15 },
  // Phones show the banner at about a third of the size, so the text is proportionally bigger.
  phone: { W: 640, H: 440, x: 36, name: 82, nameY: 118, textEnd: 610, line: 29, lineY: 166, route: 20, routeY: 204, cap: 19, pines: 9 },
};

// Snow and rain come out of a grey sky, not a blue one.
const OVERCAST = { light: { skyTop: "#A3B7C8", skyLow: "#E3EAF0" }, dark: { skyTop: "#121A30", skyLow: "#2B3654" } };

export function minnesotaDate(now = new Date()) {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);
  const label = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric" }).format(now);
  return { iso, label, edition: Math.max(1, Math.round((Date.parse(iso) - Date.parse(FIRST_EDITION)) / 86400000) + 1) };
}

// WMO weather codes: https://open-meteo.com/en/docs
export function describeWeather(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { sky: "snow", words: "snowing" };
  if (code >= 95) return { sky: "rain", words: "stormy" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { sky: "rain", words: "raining" };
  if (code === 45 || code === 48) return { sky: "clouds", words: "foggy" };
  if (code === 2 || code === 3) return { sky: "clouds", words: "cloudy" };
  return { sky: "clear", words: "clear" };
}

// What nearby airport weather stations measured (US National Weather Service, no key),
// nearest first. A forecast model can say "cloudy" while it's snowing, so the model only
// fills in snow depth, and stands in if every station is silent.
const STATIONS = ["KMML", "KTKC", "KRWF"];
const MAX_AGE = 90 * 60 * 1000;
const SNOW = ["snow", "snow_grains", "snow_pellets", "ice_pellets", "ice_crystals"];

export function describeObservation(o) {
  const seen = o.presentWeather.map((p) => p.weather);
  const has = (...kinds) => kinds.some((k) => seen.includes(k));
  if (has("thunderstorms")) return { sky: "rain", words: "stormy" };
  if (has(...SNOW)) return { sky: "snow", words: "snowing" };
  if (has("rain", "drizzle")) return { sky: "rain", words: "raining" };
  if (has("fog", "fog_mist", "freezing_fog") && (o.visibility?.value ?? Infinity) <= 1600) return { sky: "clouds", words: "foggy" };
  if (o.cloudLayers.some((c) => ["OVC", "BKN", "VV"].includes(c.amount))) return { sky: "clouds", words: "cloudy" };
  return { sky: "clear", words: "clear" };
}

/** The newest report that's recent and has a temperature. */
export function latestObservation(list, now = Date.now()) {
  return list
    .filter((o) => o.temperature?.value != null && now - Date.parse(o.timestamp) < MAX_AGE)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
}

async function json(url) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": "ashishgaire.com" }, signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// Without any answer the banner simply leaves the weather out.
export async function fetchWeather() {
  const [model, ...stations] = await Promise.all([
    json("https://api.open-meteo.com/v1/forecast?latitude=44.4&longitude=-95.8&current=temperature_2m,weather_code,snow_depth&temperature_unit=fahrenheit"),
    ...STATIONS.map((id) => json(`https://api.weather.gov/stations/${id}/observations?limit=6`)),
  ]);
  const current = model?.current;
  const deepSnow = (current?.snow_depth ?? 0) >= 0.02;

  for (const station of stations) {
    const o = latestObservation((station?.features ?? []).map((f) => f.properties));
    if (!o) continue;
    const seen = describeObservation(o);
    const tempF = Math.round((o.temperature.value * 9) / 5 + 32);
    // The depth model lags behind fresh snow, so falling snow below freezing counts too.
    return { tempF, snowOnGround: deepSnow || (seen.sky === "snow" && tempF <= 32), ...seen };
  }

  if (typeof current?.temperature_2m !== "number" || typeof current.weather_code !== "number") return null;
  return { tempF: Math.round(current.temperature_2m), snowOnGround: deepSnow, ...describeWeather(current.weather_code) };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (v) => Number(v.toFixed(1));

function ridge(rand, W, base, amp) {
  const waves = [0, 1, 2].map((i) => ({ f: (0.003 + rand() * 0.004) * (i + 1), p: rand() * Math.PI * 2, a: amp / (i + 1) }));
  const at = (x) => base + waves.reduce((sum, w) => sum + w.a * Math.sin(x * w.f + w.p), 0);
  return at;
}

function hill(at, W, H) {
  let d = `M0 ${H}`;
  for (let x = 0; x <= W; x += 20) d += `L${x} ${n(at(x))}`;
  return `${d}L${W} ${H}Z`;
}

const pine = (x, y, h) =>
  `M${n(x)} ${n(y - h)}l${n(h * 0.28)} ${n(h * 0.55)}h${n(-h * 0.16)}l${n(h * 0.24)} ${n(h * 0.45)}h${n(-h * 0.72)}l${n(h * 0.24)} ${n(-h * 0.45)}h${n(-h * 0.16)}z`;

const fonts = new Map();
function fontFace(family, file) {
  if (!fonts.has(file)) fonts.set(file, readFileSync(new URL(`../assets/fonts/${file}`, import.meta.url)).toString("base64"));
  return `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${fonts.get(file)}) format('woff2')}`;
}

// Motion is only the weather, and it stops for people who ask for less motion.
const CSS = `
.serif{font-family:'DM Serif Display',Georgia,serif}.sans{font-family:'DM Sans',system-ui,sans-serif}.mono{font-family:'DM Mono',ui-monospace,monospace}
.tw{animation:tw 3.4s ease-in-out infinite}.sm{opacity:0;animation:sm 5s ease-out infinite}
.dr{animation:dr 60s ease-in-out infinite alternate}.au{animation:au 9s ease-in-out infinite alternate}
.f1{animation:fall 16s linear infinite}.f2{animation:fall 9s linear infinite}.r1{animation:fall 1.1s linear infinite}
@keyframes tw{50%{opacity:.15}}@keyframes sm{0%{opacity:.55;transform:none}100%{opacity:0;transform:translate(12px,-30px)}}
@keyframes dr{to{transform:translateX(50px)}}@keyframes au{to{opacity:.5;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

export function renderBanner({ name, line, route, date, weather, theme, size }) {
  const s = SIZES[size];
  const { W, H } = s;
  const night = theme === "dark";
  const sky = weather?.sky ?? "clear";
  const stormy = sky === "snow" || sky === "rain";
  const p = { ...PALETTES[theme], ...(stormy ? OVERCAST[theme] : {}), ...(weather?.snowOnGround ? WINTER[theme] : {}) };
  const rand = mulberry32(Date.parse(date.iso) / 86400000);
  const phone = size === "phone";
  const out = [];

  const far = ridge(rand, W, H * 0.69, H * 0.05);
  const mid = ridge(rand, W, H * 0.79, H * 0.035);
  const near = ridge(rand, W, H * 0.915, H * 0.012);
  const aurora = night && sky === "clear" && rand() < 1 / 12;
  const lightX = W * (0.66 + rand() * 0.16);
  // On phones the text fills the top, so the sky's furniture sits underneath it.
  const lightY = phone ? H * 0.57 : H * (0.2 + rand() * 0.1);

  if (night && sky === "clear") {
    for (let i = 0; i < W / 12; i++) {
      const twinkle = i % 4 === 0 ? ` class="tw" style="animation-delay:-${n(rand() * 4)}s"` : "";
      const x = rand() * W;
      const y = rand() * H * 0.6;
      const behindText = y > s.nameY - s.name && y < s.routeY + 12 && x > s.x - 10 && x < s.textEnd;
      if (behindText) continue;
      out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(0.6 + rand() * 1.1)}" fill="#fff" opacity="${n(0.4 + rand() * 0.6)}"${twinkle}/>`);
    }
  }
  if (aurora) {
    out.push(
      `<g class="au" filter="url(#soft)"><path d="M${W * 0.4} ${H * 0.3}C${W * 0.55} ${H * 0.12} ${W * 0.7} ${H * 0.4} ${W * 1.02} ${H * 0.16}V${H * 0.34}C${W * 0.75} ${H * 0.52} ${W * 0.6} ${H * 0.26} ${W * 0.4} ${H * 0.44}Z" fill="url(#aurora)"/></g>`,
    );
  }
  if (!stormy) out.push(`<circle cx="${n(lightX)}" cy="${n(lightY)}" r="${night ? 24 : 28}" fill="${p.light}"/>`);
  if (night && !stormy) out.push(`<circle cx="${n(lightX + 10)}" cy="${n(lightY - 6)}" r="21" fill="url(#sky)"/>`);

  const clouds = sky === "clear" ? (night ? 0 : 2) : phone ? 3 : 5;
  for (let i = 0; i < clouds; i++) {
    const cx = phone ? ((i + 0.3) / clouds) * W + rand() * 40 : W * 0.54 + (i / clouds) * W * 0.46 + rand() * 40;
    const cy = H * (phone ? 0.54 + rand() * 0.08 : 0.16 + rand() * 0.26);
    const k = 0.9 + rand() * 0.8;
    out.push(
      `<g class="dr" style="animation-delay:-${n(rand() * 60)}s"><g transform="translate(${n(cx)} ${n(cy)}) scale(${n(k)})" fill="${night ? "#5A6A93" : "#fff"}" opacity="${night ? 0.45 : 0.85}"><ellipse rx="34" ry="11"/><ellipse cx="-12" cy="-7" rx="16" ry="11"/><ellipse cx="10" cy="-10" rx="18" ry="13"/></g></g>`,
    );
  }

  out.push(`<path d="${hill(far, W, H)}" fill="${p.far}"/><path d="${hill(mid, W, H)}" fill="${p.mid}"/>`);

  const cabinX = W * (0.74 + rand() * 0.14);
  const trees = [];
  for (let i = 0; i < s.pines; i++) {
    const x = rand() * W;
    const h = 30 + rand() * 34;
    if (Math.abs(x - cabinX) > 44) trees.push(pine(x, mid(x) + 6, h));
  }
  out.push(`<path d="${trees.join("")}" fill="${p.pine}"/>`);

  const cy = n(mid(cabinX) + 8);
  const smoke = [0, 1, 2].map((i) => `<circle class="sm" style="animation-delay:-${i * 1.6}s" cx="9" cy="-42" r="${3 + i}" fill="#fff"/>`).join("");
  out.push(
    `<g transform="translate(${n(cabinX)} ${cy})">${smoke}<path d="M7-36h5v12H7z" fill="${p.pine}"/><path d="M-18-20h36V0h-36z" fill="${p.cabin}"/><path d="M-23-19 0-35l23 16z" fill="${weather?.snowOnGround ? "#EEF3F8" : p.pine}"/><path d="M-12-14h10v8h-10z" fill="${p.window}"/><path d="M5-13h8V0H5z" fill="${p.pine}"/></g>`,
  );
  const lakeX = W * (0.42 + rand() * 0.14);
  out.push(
    `<ellipse cx="${n(lakeX)}" cy="${n(H * 0.885)}" rx="${size === "wide" ? 130 : 96}" ry="${H * 0.045}" fill="${p.lake}"/><path d="M${n(lakeX - 18)} ${n(H * 0.872)}h36M${n(lakeX - 9)} ${n(H * 0.889)}h18" stroke="${p.light}" stroke-width="2" stroke-linecap="round" opacity=".6"/>`,
    `<path d="${hill(near, W, H)}" fill="${p.near}"/>`,
  );

  // Falling layers: one screen of marks drawn twice, sliding down by exactly one screen.
  const layer = (count, cls, mark) => {
    const marks = Array.from({ length: count }, () => mark(rand() * W, rand() * H)).join("");
    return `<g class="${cls}"><g>${marks}</g><g transform="translate(0 -${H})">${marks}</g></g>`;
  };
  if (sky === "snow") {
    const flake = (lo, hi) => (x, y) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(lo + rand() * (hi - lo))}" fill="#fff" opacity=".9"/>`;
    out.push(layer(W / 16, "f1", flake(0.9, 1.7)), layer(W / 26, "f2", flake(1.8, 2.9)));
  }
  if (sky === "rain") {
    out.push(layer(W / 18, "r1", (x, y) => `<path d="M${n(x)} ${n(y)}l-3 14" stroke="${night ? "#9FB2DC" : "#4D7EA3"}" stroke-width="1.5" opacity=".5"/>`));
  }

  const caption = [date.label, weather && `${weather.tempF}°F and ${weather.words} in Minnesota`, aurora && "northern lights"].filter(Boolean).join(" · ");
  const stamp = `No. ${date.edition.toLocaleString("en-US")}`;
  const stampW = Math.max(84, stamp.length * s.cap * 0.62 + 24);
  const label = `${name}. ${line} ${route}. ${caption}.`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
<style>${fontFace("DM Serif Display", "DMSerifDisplay-subset.woff2")}${fontFace("DM Sans", "DMSans-500-subset.woff2")}${fontFace("DM Mono", "DMMono-subset.woff2")}${CSS}@keyframes fall{to{transform:translateY(${H}px)}}</style>
<defs><linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}"><stop stop-color="${p.skyTop}"/><stop offset="1" stop-color="${p.skyLow}"/></linearGradient>
<linearGradient id="aurora"><stop stop-color="#5BE3A6" stop-opacity="0"/><stop offset=".35" stop-color="#5BE3A6" stop-opacity=".75"/><stop offset=".7" stop-color="#8F84FF" stop-opacity=".6"/><stop offset="1" stop-color="#8F84FF" stop-opacity="0"/></linearGradient>
<filter id="soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9"/></filter><clipPath id="card"><rect width="${W}" height="${H}" rx="20"/></clipPath></defs>
<g clip-path="url(#card)"><rect width="${W}" height="${H}" fill="url(#sky)"/>
${out.join("\n")}
<text class="serif" x="${s.x - 4}" y="${s.nameY}" font-size="${s.name}" letter-spacing="-1.5" fill="${p.ink}">${name}</text>
<text class="sans" x="${s.x}" y="${s.lineY}" font-size="${s.line}" fill="${p.ink}">${line}</text>
<text class="mono" x="${s.x}" y="${s.routeY}" font-size="${s.route}" fill="${p.soft}">${route}</text>
<text class="mono" x="${s.x}" y="${H - 14}" font-size="${s.cap}" fill="${p.caption}">${caption}</text>
<g transform="translate(${n(W - stampW - 24)} 24)"><rect width="${n(stampW)}" height="${s.cap + 20}" rx="5" fill="#fff" fill-opacity=".94" stroke="#0F1B2D" stroke-opacity=".4" stroke-dasharray="4 3"/><text class="mono" x="${n(stampW / 2)}" y="${s.cap + 8}" font-size="${s.cap}" text-anchor="middle" fill="#0F1B2D">${stamp}</text></g>
</g></svg>
`;
}
