import { describe, expect, it, vi } from 'vitest';
import { boardsFrom, roundsOf, sectionsOf, type Board, type EventRound } from '../src/lib/event';
import { istanbulDay, programme } from '../src/lib/programme';
import { ROSTER } from '../src/lib/players';
import { gameRating, roundScores } from '../src/lib/roundScores';
import { standings, type Published } from '../src/lib/standings';
import fixtures from './fixtures/rounds.json';

// The test suite defaults to the two-player match. These fixtures are the Istanbul event.
vi.mock('../src/config', async read => {
  const config = await read<typeof import('../src/config')>();
  return { ...config, TOUR_ID: config.EVENT_TOUR_ID, IS_MATCH: false };
});

const sections = sectionsOf(fixtures.tours2026);
const [open, women] = sections;
const round = (n: number, finished: boolean): EventRound => ({
  name: 'Round ' + n, n, ongoing: !finished, finished,
  parts: open.parts.map((p, i) => ({ ...p, roundId: (i ? 'b' : 'a') + n })),
});
const rounds = [round(1, true), round(2, false)];
const sample = boardsFrom(fixtures.finished, open.parts[0].tourId, 1, 0);
const { white: ray, black: magnus } = sample[0];
const { white: yagiz, black: nihal } = sample[2];
const board = (id: string, white: Board['white'], black: Board['black'], result: string): Board =>
  ({ ...sample[0], id, roundId: id, white, black, result });
const boards = {
  a1: [board('a1', ray, magnus, '0-1')],
  b1: [board('b1', yagiz, nihal, '1/2-1/2')],
  a2: [board('a2', magnus, yagiz, '*')],
  b2: [board('b2', nihal, ray, '1-0')],
};
const published: Published = { round: 1, rows: [
  { name: 'Carlsen, Magnus', rank: 1, points: 1, fed: 'NOR', rating: 2792, seed: 1 },
  { name: 'Erdogmus, Yagiz Kaan', rank: 2, points: 0.5, fed: 'TUR', rating: 2536, seed: 2 },
  { name: 'Nihal, Sarin', rank: 3, points: 0.5, fed: 'IND', rating: 2712, seed: 3 },
  { name: 'Robson, Ray', rank: 4, points: 0, fed: 'USA', rating: 2652, seed: 4 },
] };
const none = () => false;

describe('standings across broadcast groups', () => {
  it('joins a player who moved up from the lower boards without awarding an unfinished game', () => {
    const table = standings(open, rounds, boards, ROSTER, undefined, false, none);
    const player = table.all.get(yagiz.fideId!)!;
    expect(player.games.map(x => [x.side, x.points])).toEqual([['white', 0.5], ['black', undefined]]);
    expect(player).toMatchObject({ win: 0, draw: 1, loss: 0, points: 0.5, rank: 3, active: true });
    expect(table.all.get(magnus.fideId!)).toMatchObject({ points: 1, win: 1, rank: 2 });
    expect(table.all.get(ray.fideId!)).toMatchObject({ loss: 2, points: 0 });
  });
  it('keeps the official tie-break order, score and round while listing every game', () => {
    const table = standings(open, rounds, boards, ROSTER, published, true, none);
    expect(table.entries.map(e => e.player.id)).toEqual([magnus, yagiz, nihal, ray].map(p => p.fideId));
    expect(table.entries[2]).toMatchObject({ rank: 3, points: 0.5, win: 0, draw: 1 });
    expect(table.entries[2].games).toHaveLength(2);
  });
  it('adds only later results to a published total and respects points awarded off board', () => {
    const base = { ...published, rows: published.rows.map(r => r.seed === 2 ? { ...r, points: 1 } : r) };
    const table = standings(open, rounds, boards, ROSTER, base, false, none);
    expect(table.all.get(nihal.fideId!)?.points).toBe(1.5);
    expect(table.all.get(yagiz.fideId!)?.points).toBe(1);
    expect(table.entries.map(p => p.rank)).toEqual([1, 2, 2, 4]);
  });
  it('withholds provisional ranks until all board groups have been read', () => {
    const table = standings(open, rounds, { a1: boards.a1, a2: boards.a2 }, [], undefined, false, none);
    expect(table.ranked).toBe(false);
    expect(table.waiting).toBe(2);
    expect(table.entries.every(e => e.rank === undefined)).toBe(true);
  });
  it('never exposes the outcome of a held game through ranking or player details', () => {
    const table = standings(open, rounds, boards, ROSTER, published, true, id => id === 'b1');
    expect(table.shield).toBe(true);
    expect(table.ranked).toBe(false);
    expect(table.all.get(yagiz.fideId!)?.games[0].points).toBeUndefined();
  });
  it('does not count duplicate game ids or present a knockout table as Swiss', () => {
    const table = standings({ ...open, phase: 'final' }, rounds, { ...boards, b1: [...boards.b1, ...boards.a1] }, [], undefined, false, none);
    expect(table.all.get(magnus.fideId!)?.win).toBe(1);
    expect(table.ranked).toBe(false);
  });
  it('accepts the ASCII draw score and leaves a missing result pending', () => {
    const games = fixtures.finished.games.slice(0, 2).map((g, i) => ({ ...g, status: i ? undefined : '1/2-1/2' }));
    expect(boardsFrom({ ...fixtures.finished, games }, 'x', 1, 0).map(b => b.result)).toEqual(['1/2-1/2', '*']);
  });
});

describe('Istanbul programme', () => {
  const plan = programme(sections, {}, true);
  it('keeps the different Swiss counts and the two conditional rapid play-offs', () => {
    const count = (phase: string, side: 'open' | 'women') => plan.filter(r => r.phase === phase && r[side]?.stage === 'round').length;
    expect([count('rapid', 'open'), count('rapid', 'women'), count('blitz', 'open'), count('blitz', 'women')]).toEqual([13, 11, 19, 15]);
    expect(plan.filter(r => r.open?.stage === 'playoff' || r.women?.stage === 'playoff')).toHaveLength(2);
    expect(plan.filter(r => r.phase === 'final')).toHaveLength(4);
    expect(new Set(plan.map(r => istanbulDay(r.at))).size).toBe(5);
    expect(plan.find(r => r.at === Date.UTC(2026, 11, 26, 16, 20))?.women).toBeUndefined();
    expect(plan.find(r => r.at === Date.UTC(2026, 11, 30, 11))?.women?.n).toBe(11);
  });
  it('keeps the real round id and does not add Istanbul rounds to another tournament', () => {
    const id = women.parts[0].tourId;
    const tours = { [id]: { tour: { id, slug: '', url: '', name: 'Women' }, rounds: [
      { id: 'link', name: 'Round 1', slug: '', url: '', startsAt: Date.UTC(2026, 11, 26, 11), ongoing: true },
    ] } };
    expect(programme(sections, tours, true)[0].women?.round).toEqual(roundsOf(women, tours)[0]);
    expect(programme(sections, tours, false)).toHaveLength(1);
    expect(programme(sections, {}, false)).toEqual([]);
  });
});

describe('opponent ratings', () => {
  it('uses the actual game rating before the published rating and the list for that event', () => {
    const player = { ...magnus, rating: 2750 };
    const other = { ...published, rows: [{ ...published.rows[0], rating: 2777 }] };
    expect(gameRating(player, open, other)).toBe(2750);
    expect(gameRating({ ...player, rating: 0 }, open, other)).toBe(2777);
    const missing = { ...player, rating: undefined };
    const roster = ROSTER.find(p => p.id === magnus.fideId)!;
    expect(gameRating(missing, open)).toBe(roster.rapid);
    expect(gameRating(missing, women)).toBeUndefined();
    expect(gameRating(missing, { ...open, phase: 'blitz' })).toBe(roster.blitz);
    expect(gameRating(missing, { ...open, phase: 'final' })).toBe(roster.blitz);
    expect(gameRating(missing, { ...open, phase: 'other' })).toBeUndefined();
  });

  it('leaves unknown and ambiguous opponents unrated', () => {
    const guest = { name: 'Guest, Player', fed: 'FRA', rating: 0 };
    const row = { ...published.rows[0], name: guest.name, fed: guest.fed };
    expect(gameRating(guest, open)).toBeUndefined();
    expect(gameRating(guest, open, { round: 1, rows: [row, { ...row, rating: 2142 }] })).toBeUndefined();
  });
});

describe('points beside a player on a specific board', () => {
  it('shows the total across board groups, including a draw but excluding an unfinished game', () => {
    const { score } = roundScores(open, rounds, 2, boards, undefined, none);
    expect(score(boards.a2[0], 'white')).toBe(1);
    expect(score(boards.a2[0], 'black')).toBe(0.5);
    expect(score(boards.b2[0], 'white')).toBe(1.5);
    expect(score(boards.b2[0], 'black')).toBe(0);
  });
  it('uses an official bye once and never adds the current round twice', () => {
    const base = { ...published, rows: published.rows.map(row => ({ ...row, points: row.seed === 3 ? 1 : row.points })) };
    expect(roundScores(open, rounds, 2, { b2: boards.b2 }, base, none).score(boards.b2[0], 'white')).toBe(2);
    const updated = { round: 2, rows: base.rows.map(row => ({ ...row, points: row.seed === 3 ? 2 : row.points })) };
    expect(roundScores(open, rounds, 2, boards, updated, none).score(boards.b2[0], 'white')).toBe(2);
    expect(roundScores(open, rounds, 1, boards, updated, none).score(boards.b1[0], 'black')).toBe(0.5);
  });
  it('does not invent missing points or disclose a held result or a Swiss total in a final', () => {
    expect(roundScores(open, rounds, 2, { b2: boards.b2 }, undefined, none).score(boards.b2[0], 'white')).toBeUndefined();
    expect(roundScores(open, rounds, 2, boards, published, id => id === 'b1').score(boards.a2[0], 'black')).toBeUndefined();
    expect(roundScores({ ...open, phase: 'final' }, rounds, 2, boards, published, none).score(boards.b2[0], 'black')).toBeUndefined();
  });
});
