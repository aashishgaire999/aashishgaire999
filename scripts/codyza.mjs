// Codyza's homepage shows "74 builders · 68 projects shipped". Reading it keeps the README in
// step. If the site is down or that line changes, the numbers already in the README stay.
export function parseCodyza(html) {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&middot;|&#183;/g, "·")
    .replace(/\s+/g, " ");
  const match = text.match(/(\d{1,5}) builders? · (\d{1,5}) projects? shipped/i);
  if (!match || !Number(match[1]) || !Number(match[2])) return null;
  return { members: Number(match[1]), projects: Number(match[2]) };
}

export async function fetchCodyza() {
  try {
    const res = await fetch("https://www.codyza.com/", { signal: AbortSignal.timeout(8000) });
    return res.ok ? parseCodyza(await res.text()) : null;
  } catch {
    return null;
  }
}

export function fillNumbers(readme, numbers) {
  if (!numbers) return readme;
  return readme.replace(
    /(<!-- codyza -->)[\s\S]*?(<!-- \/codyza -->)/,
    `$1${numbers.members} members and ${numbers.projects} shipped projects so far$2`,
  );
}
