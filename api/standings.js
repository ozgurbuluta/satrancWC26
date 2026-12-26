// The four official Swiss events, also used in scripts/build-roster.mjs.
// The request never supplies a host, a tournament number or an arbitrary upstream path.
const events = new Map([
  ['rapid-open', [1562607, 13]],
  ['rapid-women', [1562611, 11]],
  ['blitz-open', [1562609, 19]],
  ['blitz-women', [1562612, 15]],
]);

const entities = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', frac12: '½' };
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, key) => {
  if (key[0] !== '#') return entities[key.toLowerCase()] ?? all;
  const n = key[1] === 'x' ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1));
  return n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}).replace(/\s+/g, ' ').trim();

/** Only publish a complete, ordered result table. A starting list is never a ranking. */
export function parseStandings(html, maxRound) {
  const heading = /(?:rank(?:ing)?\s+after\s+round\s+(\d+)|final\s+ranking\s+after\s+(\d+)\s+rounds?)/i.exec(plain(html));
  const round = Number(heading?.[1] ?? heading?.[2]);
  if (!Number.isInteger(round) || round < 1 || round > maxRound) return null;
  const rows = [];
  let columns;
  const seen = new Set();
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), m => plain(m[1]));
    const idx = name => cells.findIndex(x => x.toLowerCase().replace(/[\s.]/g, '') === name);
    if (idx('rk') >= 0 && idx('name') > 0 && idx('pts') > 0) {
      columns = { name: idx('name'), fed: idx('fed'), rating: idx('rtg'), score: idx('pts') };
      continue;
    }
    if (!columns || !/^\d+$/.test(cells[0]) || !/^\d+$/.test(cells[1])) continue;
    const rank = Number(cells[0]);
    const seed = Number(cells[1]);
    // Some versions span the title and flag cells with a single heading.
    let fedAt = columns.fed;
    if (!/^[A-Z]{3}$/.test(cells[fedAt])) fedAt = cells.findIndex((s, i) => i > 2 && /^[A-Z]{3}$/.test(s) && /^\d{1,4}$/.test(cells[i + 1]));
    const name = cells.slice(2, fedAt).filter(s => s.length > 3).at(-1) || cells[columns.name];
    const fed = cells[fedAt];
    const rating = Number(cells[fedAt + 1]);
    const points = Number(cells[fedAt + 2]?.replace(',', '.').replace('½', '.5'));
    if (!name || name.length > 110 || !/^[A-Z]{3}$/.test(fed) || !Number.isInteger(rating) || rating < 0 || rating > 3500 ||
        !cells[fedAt + 2] || !(points >= 0 && points <= round) || !Number.isInteger(points * 2) ||
        rank !== rows.length + 1 || seed < 1 || seen.has(seed) || points > (rows.at(-1)?.points ?? round)) return null;
    seen.add(seed);
    rows.push({ rank, seed, name, fed, rating, points });
  }
  return rows.length ? { round, rows } : null;
}

export default async function handler(req, res) {
  const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
  const entry = events.get(params.get('section'));
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!entry || (req.method && req.method !== 'GET' && req.method !== 'HEAD')) {
    res.statusCode = 400;
    return res.end('{}');
  }
  const [number, rounds] = entry;
  let table = null;
  try {
    const response = await fetch('https://s2.chess-results.com/tnr' + number + '.aspx?lan=1&art=1&zeilen=99999', {
      signal: AbortSignal.timeout(7000),
    });
    if (response.ok) table = parseStandings(await response.text(), rounds);
  } catch {
    // The browser can still calculate provisional scores from the broadcast.
  }
  if (!table || table.rows.length < 50) {
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.end('{"table":null}');
  }
  res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
  res.end(JSON.stringify({ table }));
}
