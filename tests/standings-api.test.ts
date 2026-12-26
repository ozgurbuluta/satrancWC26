import { describe, expect, it } from 'vitest';
// @ts-expect-error The Vercel function is JavaScript.
import handler, { parseStandings } from '../api/standings.js';

const html = `<h2>Rank after Round 3</h2>
<table><tr><th>Rk.</th><th>SNo</th><th></th><th>Name</th><th>FED</th><th>Rtg</th><th>Pts.</th><th>TB1</th></tr>
<tr><td>1</td><td>91</td><td>GM</td><td><a>Gurel, Ediz</a></td><td><a>TUR</a></td><td>2539</td><td>2,5</td><td>5</td></tr>
<tr><td>2</td><td>1</td><td>GM</td><td>Carlsen, Magnus</td><td>NOR</td><td>2792</td><td>2½</td><td>4</td></tr></table>`;

describe('official Swiss results', () => {
  it('keeps published tie-break order and handles half points', () => {
    expect(parseStandings(html, 13)).toEqual({ round: 3, rows: [
      { rank: 1, seed: 91, name: 'Gurel, Ediz', fed: 'TUR', rating: 2539, points: 2.5 },
      { rank: 2, seed: 1, name: 'Carlsen, Magnus', fed: 'NOR', rating: 2792, points: 2.5 },
    ] });
  });
  it('rejects starting lists, missing ranks and invalid points', () => {
    for (const s of [html.replace('Rank after Round 3', 'Starting rank'), html.replace('>2<', '>3<'), html.replace('2,5', '4'), html.replace('2½', 'lost')]) {
      expect(parseStandings(s, 13)).toBeNull();
    }
  });
  it('accepts only known competition keys', async () => {
    const res = { statusCode: 0, setHeader() {}, end() {} };
    await handler({ url: '/api/standings?section=other' }, res);
    expect(res.statusCode).toBe(400);
  });
});
