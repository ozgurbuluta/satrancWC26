import { describe, expect, it } from 'vitest';
import { ALERT_EVERY_MS, kindFor, observe, pickAlert, STALE_MS, standingOf, type GameState, type Watched } from '../src/lib/alerts';

const cp = (n: number) => ({ cp: n, depth: 14 });
const run = (states: GameState[], from = 0) => states.reduce<Watched | undefined>((w, s, i) => observe(w, s, from + i * 1000), undefined)!;

describe('how a game stands', () => {
  it('is winning from two and a half pawns, or with a mate', () => {
    expect(standingOf(cp(249))).toBe('even');
    expect(standingOf(cp(250))).toBe('white');
    expect(standingOf(cp(-250))).toBe('black');
    expect(standingOf({ mate: -7, depth: 14 })).toBe('black');
  });

  it('does not flicker around the line', () => {
    expect(standingOf(cp(180), 'white')).toBe('white');
    expect(standingOf(cp(110), 'white')).toBe('even');
    expect(standingOf(cp(180), 'black')).toBe('even');
  });
});

describe('what counts as a change', () => {
  it('the first look is only remembered', () => {
    const w = run(['white']);
    expect(kindFor(w.told, w.now, 'white')).toBeUndefined();
  });

  it('one odd look is not a change, two in a row are', () => {
    expect(run(['even', 'white']).now).toBe('even');
    expect(run(['even', 'white', 'even', 'white']).now).toBe('even');
    expect(run(['even', 'white', 'white']).now).toBe('white');
  });

  it('a result counts at once', () => {
    expect(run(['even', '0-1']).now).toBe('0-1');
  });
});

describe('which word it is, from the followed player’s side', () => {
  it.each<[GameState, GameState, string | undefined, string | undefined]>([
    ['even', 'white', 'winning', 'losing'],
    ['white', 'even', 'slipped', 'back'],
    ['black', 'white', 'turned', 'collapsed'],
    ['even', '1-0', 'won', 'lost'],
    ['black', '1-0', 'won', 'lost'],
    // already said to be coming
    ['white', '1-0', undefined, undefined],
    ['white', '1/2-1/2', 'missed', 'held'],
    // a quiet draw is not news
    ['even', '1/2-1/2', undefined, undefined],
    ['1-0', '1-0', undefined, undefined],
  ])('%s to %s', (told, now, white, black) => {
    expect(kindFor(told, now, 'white')).toBe(white);
    expect(kindFor(told, now, 'black')).toBe(black);
  });
});

describe('one at a time', () => {
  const game = (id: string, told: GameState, now: GameState, since: number) => ({ id, side: 'white' as const, watched: { told, now, since } });
  const T = 1_000_000;

  it('never two within thirty seconds', () => {
    const games = [game('a', 'even', 'white', T)];
    expect(pickAlert(games, T, undefined)?.id).toBe('a');
    expect(pickAlert(games, T + ALERT_EVERY_MS - 1, T)).toBeUndefined();
    expect(pickAlert(games, T + ALERT_EVERY_MS, T)?.id).toBe('a');
  });

  it('the more dramatic first, then the newer', () => {
    const games = [game('a', 'even', 'white', T), game('b', 'white', 'black', T - 5000), game('c', 'even', 'black', T + 1000)];
    expect(pickAlert(games, T + 2000, undefined)?.id).toBe('b');
    expect(pickAlert([games[0], games[2]], T + 2000, undefined)?.id).toBe('c');
  });

  it('a swing that has swung back, and old news, are not told', () => {
    expect(pickAlert([game('a', 'even', 'even', T)], T, undefined)).toBeUndefined();
    expect(pickAlert([game('a', 'even', 'white', T)], T + STALE_MS + 1, undefined)).toBeUndefined();
  });
});
