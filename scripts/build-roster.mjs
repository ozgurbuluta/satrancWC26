// Writes src/data/roster.json: everyone on the official starting lists of the FIDE World Rapid & Blitz
// Championships 2026, so players can be found and starred before the first round is paired.
//
//   node scripts/build-roster.mjs            asks chess-results.com for the four lists
//   node scripts/build-roster.mjs <folder>   reads <number>.html files saved earlier
//
// Run it again if the lists change. A player who is missing here still appears once a round with them is published.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** chess-results tournament numbers, as linked from the event's site. The bit says which lists a player is on. */
const LISTS = [
  { no: 1562607, bit: 1, rating: 'rapid' }, // open, rapid
  { no: 1562609, bit: 2, rating: 'blitz' }, // open, blitz
  { no: 1562611, bit: 4, rating: 'rapid' }, // women, rapid
  { no: 1562612, bit: 8, rating: 'blitz' }, // women, blitz
];

const folder = process.argv[2];
const page = async no => {
  if (folder) return readFile(join(folder, `${no}.html`), 'utf8');
  const res = await fetch(`https://s2.chess-results.com/tnr${no}.aspx?lan=1&art=0&zeilen=99999`);
  if (!res.ok) throw new Error(`${res.status} for list ${no}`);
  return res.text();
};

const NAMED = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const text = html =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) => (code ? String.fromCodePoint(Number(code)) : (NAMED[name] ?? all)))
    .replace(/\s+/g, ' ')
    .trim();

const players = new Map();
for (const list of LISTS) {
  const html = await page(list.no);
  let found = 0;
  for (const row of html.matchAll(/<tr class="CRng\d[^"]*">([\s\S]*?)<\/tr>/g)) {
    // number, flag, title, name, FIDE id, federation, rating
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => text(m[1]));
    const [, , title, name, id, fed, rating] = cells;
    if (!/^\d{3,9}$/.test(id ?? '') || !name || !/^[A-Z]{3}$/.test(fed ?? '')) continue;
    found++;
    const p = players.get(id) ?? { id, name, title: /^[A-Z]{2,3}$/.test(title) ? title : '', fed, rapid: 0, blitz: 0, lists: 0 };
    p[list.rating] = Number(rating) || 0;
    p.lists |= list.bit;
    players.set(id, p);
  }
  if (found < 50) throw new Error(`list ${list.no}: only ${found} players read, the page has changed`);
  console.log(`list ${list.no}: ${found} players`);
}

const best = p => Math.max(p.rapid, p.blitz);
const rows = [...players.values()].sort((a, b) => best(b) - best(a) || a.name.localeCompare(b.name));
const json = `[\n${rows.map(p => JSON.stringify([p.id, p.name, p.title, p.fed, p.rapid, p.blitz, p.lists])).join(',\n')}\n]\n`;
await writeFile(new URL('../src/data/roster.json', import.meta.url), json);
console.log(`${rows.length} players written`);
