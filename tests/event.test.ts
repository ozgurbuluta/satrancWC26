import { describe, expect, it } from 'vitest';
import { boardsFrom, clockOf, currentRound, currentSections, pointsOf, roundsOf, scoreBefore, sectionsOf, sideOf, stateOf, type Board } from '../src/lib/event';
import type { RoundInfo, RoundJson, TournamentInfo } from '../src/lib/lichess';
import fixtures from './fixtures/rounds.json';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 26, 11, 5);
const info = (id: string, name: string, startsAt: number | undefined, flags: Partial<RoundInfo> = {}): RoundInfo => ({ id, name, slug: '', url: '', startsAt, ...flags });
const tour = (id: string, rounds: RoundInfo[]): TournamentInfo => ({ tour: { id, name: id, slug: '', url: '' }, rounds });

describe('the tournaments of an event', () => {
  it('the 2026 edition: three stages, open and women, boards 31+ joined to the first thirty', () => {
    const sections = sectionsOf(fixtures.tours2026);
    expect(sections.map(s => s.id)).toEqual(['rapid-open', 'rapid-women', 'blitz-open', 'blitz-women', 'final-open', 'final-women']);
    expect(sections[0].parts).toEqual([
      { tourId: 'wUgQa6Qd', firstBoard: 1 },
      { tourId: 'TJVFnFcL', firstBoard: 31 },
    ]);
    expect(sections[2].parts.map(p => p.tourId)).toEqual(['6IfWO9Z4', 'at3BwiaH']);
  });

  it('last year’s names mean the same', () => {
    expect(sectionsOf(fixtures.tours2025).map(s => s.id)).toEqual(['rapid-open', 'rapid-women', 'blitz-open', 'blitz-women', 'final-open', 'final-women']);
  });

  it('a second part called "30+" still begins after the first one ends', () => {
    const [s] = sectionsOf([{ id: 'b', name: 'World Blitz | Boards 30+' }, { id: 'a', name: 'World Blitz | Boards 1-30' }]);
    expect(s.parts).toEqual([{ tourId: 'a', firstBoard: 1 }, { tourId: 'b', firstBoard: 31 }]);
  });

  it('an event with names it does not know keeps them apart', () => {
    expect(sectionsOf([{ id: 'x', name: 'Masters' }, { id: 'y', name: 'Challengers' }]).map(s => [s.id, s.name])).toEqual([['x', 'Masters'], ['y', 'Challengers']]);
  });
});

describe('the rounds of a competition', () => {
  const [open] = sectionsOf(fixtures.tours2026);
  const [a, b] = open.parts.map(p => p.tourId);

  it('are put together by name; one still being played is not finished', () => {
    const rounds = roundsOf(open, {
      [a]: tour(a, [info('a1', 'Round 1', T0, { finished: true }), info('a2', 'Round 2', T0 + 60 * MIN)]),
      [b]: tour(b, [info('b1', 'Round 1', T0, { ongoing: true }), info('b2', 'Round 2', T0 + 60 * MIN)]),
    });
    expect(rounds).toHaveLength(2);
    expect(rounds[0]).toMatchObject({ n: 1, ongoing: true, finished: false, startsAt: T0 });
    expect(rounds[0].parts.map(p => [p.roundId, p.firstBoard])).toEqual([['a1', 1], ['b1', 31]]);
  });

  it('the one to show: live, else about to start, else the last played, else the first', () => {
    const at = (flags: Partial<RoundInfo>[], now: number) =>
      currentRound(roundsOf(open, { [a]: tour(a, flags.map((f, i) => info(`a${i + 1}`, `Round ${i + 1}`, T0 + i * 60 * MIN, f))) }), now)?.n;
    const done = { finished: true };
    expect(at([{}, {}, {}], T0 - 24 * 60 * MIN)).toBe(1);
    expect(at([{ ongoing: true }, {}, {}], T0 + 5 * MIN)).toBe(1);
    expect(at([done, {}, {}], T0 + 40 * MIN)).toBe(1); // a break: the round just played
    expect(at([done, {}, {}], T0 + 50 * MIN)).toBe(2); // about to start
    expect(at([done, done, done], T0 + 600 * MIN)).toBe(3);
  });
});

describe('the competitions that matter now', () => {
  const sections = sectionsOf(fixtures.tours2026);
  const DAY = 24 * 60 * MIN;
  const tours = (rapid: Partial<RoundInfo>, blitz: Partial<RoundInfo> = {}) =>
    Object.fromEntries(sections.flatMap(s => s.parts.map(p => [p.tourId, tour(p.tourId, [info(`${p.tourId}1`, 'Round 1', s.phase === 'rapid' ? T0 : T0 + 3 * DAY, s.phase === 'rapid' ? rapid : s.phase === 'blitz' ? blitz : {})])])));
  const ids = (t: Record<string, TournamentInfo>, now: number) => currentSections(sections, t, now).map(s => s.id);

  it('rapid before and while it is played, and after it until the blitz is near', () => {
    for (const [t, now] of [[tours({}), T0 - 4 * DAY], [tours({ ongoing: true }), T0], [tours({ finished: true }), T0 + DAY]] as const)
      expect(ids(t, now)).toEqual(['rapid-open', 'rapid-women']);
  });

  it('blitz from three hours before it, and while any of it is played', () => {
    const blitz = sections.filter(s => s.phase === 'blitz');
    const t = tours({ finished: true });
    // the finals are far off in this calendar
    for (const s of sections.filter(x => x.phase === 'final')) for (const p of s.parts) t[p.tourId] = tour(p.tourId, [info('f', 'Finals', T0 + 5 * DAY)]);
    expect(ids(t, T0 + 3 * DAY - 2 * 60 * MIN)).toEqual(blitz.map(s => s.id));
  });
});

describe('the boards of a round', () => {
  const finished = boardsFrom(fixtures.finished as unknown as RoundJson, 'eh5vhBX4', 1, T0);
  const live = boardsFrom(fixtures.live as unknown as RoundJson, 'x', 31, T0);

  it('carry players, result, position and table', () => {
    expect(finished[0]).toMatchObject({ no: 1, roundId: 'aq4Oqyux', result: '0-1', lastMove: 'c6c2', plies: 86, black: { fideId: '1503014', fed: 'NOR', clock: 95 } });
    expect(finished.map(stateOf)).toEqual(Array(5).fill('over'));
    expect(live.map(b => b.no)).toEqual([31, 32, 33]);
    expect(live.map(stateOf)).toEqual(['live', 'live', 'live']);
  });

  it('a clock runs only for the side to move, from when the last move was played', () => {
    const b = live[0]; // Black to move, thinking for 917 s when it was read
    expect(b.movedAt).toBe(T0 - 917_000);
    expect(clockOf(b, 'black', T0 + 3000)).toBe(4900 - 920);
    expect(clockOf(b, 'white', T0 + 3000)).toBe(5528);
    expect(clockOf(finished[0], 'white', T0 + 99_000)).toBe(13);
  });

  it('a game that has not started is ahead', () => {
    const [b] = boardsFrom({ round: info('r', 'Round 1', T0), games: [{ id: 'g', name: '', players: [{ name: 'A' }, { name: 'B' }] }, { id: 'h', name: 'no players yet' }] }, 't', 1, T0);
    expect(stateOf(b)).toBe('ahead');
    expect(b.plies).toBe(0);
  });

  it('what a player has scored, only when every earlier round is known', () => {
    const [open] = sectionsOf([{ id: 't', name: 'Rapid Open' }]);
    const rounds = roundsOf(open, { t: tour('t', [1, 2, 3].map(n => info(`r${n}`, `Round ${n}`, T0, { finished: n < 3 }))) });
    const seat = (roundId: string, white: string, result: string): Board => ({ ...finished[0], roundId, white: { name: white, fideId: white }, black: { name: 'z', fideId: 'z' }, result });
    const boards = { r1: [seat('r1', '7', '1-0')], r2: [seat('r2', '7', '1/2-1/2')] };
    expect(scoreBefore('7', rounds, 3, boards)).toBe(1.5);
    expect(scoreBefore('z', rounds, 3, boards)).toBe(0.5);
    expect(scoreBefore('7', rounds, 1, boards)).toBe(0);
    expect(scoreBefore('7', rounds, 3, { r1: boards.r1 })).toBeUndefined();
    expect(scoreBefore('9', rounds, 3, boards)).toBeUndefined(); // sat at no board: a bye cannot be told from an absence
    expect(pointsOf(finished[0], sideOf(finished[0], '1503014')!)).toBe(1);
  });
});
