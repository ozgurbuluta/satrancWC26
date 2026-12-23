import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootEvent, CARLSEN, EDIZ, fake, MIN, NEPO, other, resetFake, T0, YAGIZ, type FakeBoard } from './event.helpers';

/** What the engine will say about a position, by its number of moves. */
const verdicts = new Map<string, number>();
const known = new Map<string, { cp: number; depth: number }>();
vi.mock('../src/lib/engine', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/lib/engine')>()),
  isSmallDevice: () => false,
  scoreOf: (fen: string) => known.get(fen),
  glance: async (fen: string, closer: boolean) => {
    const score = { cp: verdicts.get(fen) ?? 0, depth: closer ? 18 : 14 };
    known.set(fen, score);
    return score;
  },
}));

const fenAt = (n: number) => `rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 ${n}`;
const live = (b: Omit<FakeBoard, 'sans'>): FakeBoard => ({ sans: ['e4'], fen: fenAt(20), lastMove: 'e2e4', thinkTime: 5, ...b });
const star = (...players: { fideId: number; name: string }[]) => localStorage.setItem('satranc:favourites', JSON.stringify(players.map(p => ({ id: String(p.fideId), name: p.name, women: false }))));

const start = async () => {
  const mod = await bootEvent();
  const watch = await import('../src/watch');
  watch.startWatching();
  await vi.advanceTimersByTimeAsync(20_000); // the first look at every game
  return { ...mod, ...watch };
};

/** A game moves on to a new position that stands so. */
let n = 20;
const swing = (round: string, i: number, cp: number) => {
  const fen = fenAt(++n);
  verdicts.set(fen, cp);
  fake.boards[round][i] = { ...fake.boards[round][i], fen };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0 + 5 * MIN);
  localStorage.clear();
  verdicts.clear();
  known.clear();
  window.history.replaceState(null, '', '/?tour=tA');
  resetFake();
  fake.boards.a1 = [live({ id: 'gCarlsen', white: CARLSEN, black: other(1) }), live({ id: 'gNepo', white: other(2), black: NEPO })];
  fake.boards.b1 = [live({ id: 'gYagiz', white: YAGIZ, black: other(3) }), live({ id: 'gEdiz', white: other(4), black: EDIZ })];
  fake.boards.w1 = [];
  star(CARLSEN, NEPO, YAGIZ, EDIZ);
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

describe('a word about a favourite’s game', () => {
  it('comes when it is suddenly winning, and opens that game', async () => {
    const { useAlert, useStore } = await start();
    expect(useStore.getState().gameId).toBe('gCarlsen');
    expect(useAlert.getState().alert).toBeNull();
    swing('b1', 0, 420);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useAlert.getState().alert).toMatchObject({ kind: 'winning', side: 'white', player: { id: String(YAGIZ.fideId) }, board: { id: 'gYagiz' }, score: { cp: 420 } });
  });

  it('is from the side of the player who is followed', async () => {
    const { useAlert } = await start();
    swing('a1', 1, 500);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useAlert.getState().alert).toMatchObject({ kind: 'losing', side: 'black', player: { id: String(NEPO.fideId) } });
  });

  it('never comes more than once in thirty seconds, however much happens', async () => {
    const { useAlert } = await start();
    const shown: number[] = [];
    useAlert.subscribe((s, before) => {
      if (s.alert && s.alert !== before.alert) shown.push(Date.now());
    });
    // two minutes in which every followed game turns over again and again
    for (let i = 0; i < 24; i++) {
      for (const [round, k] of [['a1', 1], ['b1', 0], ['b1', 1]] as const) swing(round, k, i % 4 < 2 ? 600 : -600);
      await vi.advanceTimersByTimeAsync(5000);
      if (useAlert.getState().alert) useAlert.getState().close('dismissed');
    }
    expect(shown.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < shown.length; i++) expect(shown[i] - shown[i - 1]).toBeGreaterThanOrEqual(30_000);
  });

  it('is not about the game on the board, unless a list has taken its place', async () => {
    const { useAlert, useStore } = await start();
    swing('a1', 0, 700);
    known.set(fenAt(n), { cp: 700, depth: 20 }); // the board's own engine knows
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toBeNull();
    useStore.getState().setView('favourites');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toBeNull(); // it was seen on the board already
    swing('a1', 0, 0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toMatchObject({ kind: 'slipped', board: { id: 'gCarlsen' } });
  });

  it('stays away while the viewer is paused, has turned it off, or keeps spoilers out', async () => {
    const { useAlert, useStore } = await start();
    useStore.setState({ paused: true });
    swing('b1', 0, 420);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toBeNull();
    useStore.setState({ paused: false });
    useStore.getState().setSetting('alerts', false);
    await vi.advanceTimersByTimeAsync(5000);
    useStore.getState().setSetting('alerts', true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useAlert.getState().alert).toBeNull(); // not saved up for later
    useStore.getState().setSetting('spoilerShield', true);
    swing('b1', 1, -500);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toBeNull();
  });

  it('says nothing of players who are not starred', async () => {
    star(CARLSEN);
    const { useAlert } = await start();
    swing('b1', 0, 900);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useAlert.getState().alert).toBeNull();
  });
});
