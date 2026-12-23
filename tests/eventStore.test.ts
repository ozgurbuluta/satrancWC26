import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootEvent, CARLSEN, EDIZ, fake, MIN, NEPO, other, pgnOf, resetFake, roundInfo, T0, YAGIZ, type FakeBoard } from './event.helpers';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const live = (b: Omit<FakeBoard, 'sans'>): FakeBoard => ({ sans: ['e4'], fen: AFTER_E4, lastMove: 'e2e4', thinkTime: 5, ...b });
const star = (...players: { fideId: number; name: string }[]) => localStorage.setItem('satranc:favourites', JSON.stringify(players.map(p => ({ id: String(p.fideId), name: p.name, women: false }))));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0 + 5 * MIN);
  localStorage.clear();
  window.history.replaceState(null, '', '/?tour=tA');
  resetFake();
  fake.boards.a1 = [live({ id: 'gCarlsen', white: CARLSEN, black: other(1) }), live({ id: 'gNepo', white: other(2), black: NEPO })];
  fake.boards.b1 = [live({ id: 'gYagiz', white: YAGIZ, black: other(3) }), live({ id: 'gEdiz', white: other(4), black: EDIZ })];
  fake.boards.w1 = [live({ id: 'gWomen', white: other(5), black: other(6) })];
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

describe('opening the page on an event', () => {
  it('starts with the first board and follows its round', async () => {
    const { useStore, useEvent, selectGameData } = await bootEvent();
    expect(useStore.getState().gameId).toBe('gCarlsen');
    expect(selectGameData(useStore.getState())?.plies).toHaveLength(1);
    expect(fake.feeds.has('a1')).toBe(true);
    expect(useEvent.getState().ready).toBe(true);
    expect(useEvent.getState().anchor).toBe(String(CARLSEN.fideId));
  });

  it('starts with a favourite who is playing, wherever that board is', async () => {
    star(YAGIZ);
    const { useStore, useEvent } = await bootEvent();
    expect(useStore.getState().gameId).toBe('gYagiz');
    expect(useStore.getState().roundId).toBe('b1');
    expect(useEvent.getState().boards.b1[0].no).toBe(31);
  });

  it('a link to one board opens that board', async () => {
    fake.tours.tB.rounds[0].id = 'bbbbbbb1';
    fake.boards.bbbbbbb1 = [live({ id: 'gggggggg', white: other(8), black: other(9) })];
    window.history.replaceState(null, '', '/?tour=tA&oyun=bbbbbbb1.gggggggg');
    const { useStore } = await bootEvent();
    expect(useStore.getState().gameId).toBe('gggggggg');
  });

  it('before the first pairings there is no board; the first one opens when they are published', async () => {
    vi.setSystemTime(T0 - 24 * 60 * MIN);
    for (const t of Object.values(fake.tours)) t.rounds.forEach(r => delete r.ongoing);
    const boards = fake.boards;
    fake.boards = {};
    const { useStore, useEvent } = await bootEvent();
    expect(useEvent.getState().ready).toBe(true);
    expect(useStore.getState().gameId).toBeUndefined();
    vi.setSystemTime(T0 - 30 * MIN);
    fake.boards = { a1: boards.a1.map(b => ({ ...b, sans: [], fen: undefined, lastMove: undefined })) };
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(useStore.getState().gameId).toBe('gCarlsen');
    expect(useStore.getState().revealed).toBe(0);
  });

  it('runs the clock from what the list knows about the last move', async () => {
    const { useStore, selectGameData, clocksAt } = await bootEvent();
    const g = selectGameData(useStore.getState())!;
    const clocks = clocksAt(g, 1, true, 0);
    expect(clocks.running).toBe('black');
    expect(clocks.thinking).toBeGreaterThan(4);
    expect(clocks.thinking).toBeLessThan(15);
  });
});

describe('going from board to board', () => {
  it('another board of the same round is shown at once from the feed, without opening another one', async () => {
    const { useStore, useEvent, selectGameData } = await bootEvent();
    const nepo = { ...fake.boards.a1[1], sans: ['e4', 'c5', 'Nf3'] };
    fake.feeds.get('a1')!(pgnOf('a1', nepo), 'stream');
    fake.asked = [];
    const board = useEvent.getState().boards.a1[1];
    useEvent.getState().open(board, 'manual');
    expect(selectGameData(useStore.getState())?.plies).toHaveLength(3);
    expect(useStore.getState().revealed).toBe(3);
    expect(fake.asked.filter(x => x.startsWith('stream:') || x.includes('/'))).toEqual([]);
  });

  it('a board of another round brings its own feed, and the old one is let go', async () => {
    const { useStore, useEvent, selectGameData } = await bootEvent();
    useEvent.getState().open(useEvent.getState().boards.b1?.[1] ?? { ...fakeBoard(), id: 'x' }, 'manual');
    await vi.advanceTimersByTimeAsync(10);
    expect(useStore.getState().gameId).toBe('gEdiz');
    expect(selectGameData(useStore.getState())?.white.name).toBe('Player4, A');
    expect([...fake.feeds.keys()]).toEqual(['b1']);
  });

  it('only the open game is worked through as moves come in', async () => {
    const { useStore } = await bootEvent();
    fake.feeds.get('a1')!(pgnOf('a1', { ...fake.boards.a1[1], sans: ['e4', 'e5'] }), 'stream');
    expect(Object.keys(useStore.getState().games)).toEqual(['gCarlsen']);
    fake.feeds.get('a1')!(pgnOf('a1', { ...fake.boards.a1[0], sans: ['e4', 'e5'] }), 'stream');
    expect(useStore.getState().revealed).toBe(2);
  });

  it('a move the feed missed is fetched when the list shows it', async () => {
    const { useStore } = await bootEvent();
    fake.boards.a1[0] = { ...fake.boards.a1[0], sans: ['e4', 'e5'], fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', lastMove: 'e7e5' };
    await vi.advanceTimersByTimeAsync(12_000);
    expect(useStore.getState().revealed).toBe(2);
  });
});

const fakeBoard = () => ({ id: '', roundId: 'b1', tourId: 'tB', no: 32, white: { name: '' }, black: { name: '' }, fen: '', result: '*', plies: 0 });

describe('following a player into the next round', () => {
  const finishRound1 = () => {
    for (const id of ['a1', 'b1']) fake.boards[id] = fake.boards[id].map(b => ({ ...b, status: '1-0' }));
    fake.feeds.get('b1')?.(pgnOf('b1', fake.boards.b1[0]), 'stream');
    for (const t of Object.values(fake.tours)) t.rounds[0] = { ...t.rounds[0], ongoing: false, finished: true };
  };
  const startRound2 = () => {
    for (const t of Object.values(fake.tours)) t.rounds[1] = { ...t.rounds[1], ongoing: true };
    fake.boards.a2 = [live({ id: 'g2Yagiz', white: CARLSEN, black: YAGIZ })];
    fake.boards.b2 = [live({ id: 'g2x', white: other(1), black: other(2) })];
  };

  it('announces the player’s next game and opens it after the countdown', async () => {
    star(YAGIZ);
    const { useStore } = await bootEvent();
    finishRound1();
    await vi.advanceTimersByTimeAsync(MIN);
    expect(useStore.getState().resultVisible).toBe(true);
    expect(useStore.getState().nextUp).toBeNull();
    vi.setSystemTime(T0 + 61 * MIN);
    startRound2();
    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      expect(useStore.getState().nextUp?.board?.id).toBe('g2Yagiz');
    }, { timeout: 100_000 });
    expect(useStore.getState().gameId).toBe('gYagiz');
    await vi.advanceTimersByTimeAsync(12_000);
    expect(useStore.getState().gameId).toBe('g2Yagiz');
  });

  it('"stay here" keeps the game, and nothing is announced while paused', async () => {
    star(YAGIZ);
    const { useStore } = await bootEvent();
    finishRound1();
    await vi.advanceTimersByTimeAsync(MIN);
    useStore.getState().pause();
    useStore.setState({ paused: true });
    vi.setSystemTime(T0 + 61 * MIN);
    startRound2();
    await vi.advanceTimersByTimeAsync(MIN);
    expect(useStore.getState().nextUp).toBeNull();
    useStore.setState({ paused: false });
    await vi.advanceTimersByTimeAsync(2000);
    expect(useStore.getState().nextUp?.board?.id).toBe('g2Yagiz');
    useStore.getState().stayHere();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useStore.getState().gameId).toBe('gYagiz');
    expect(useStore.getState().nextUp).toBeNull();
  });

  it('a game of an earlier round that was opened to look back at is not left', async () => {
    star(YAGIZ);
    const { useStore, useEvent } = await bootEvent();
    finishRound1();
    await vi.advanceTimersByTimeAsync(MIN);
    vi.setSystemTime(T0 + 61 * MIN);
    startRound2();
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(useStore.getState().gameId).toBe('g2Yagiz');
    useEvent.getState().open(useEvent.getState().boards.b1[0], 'manual');
    await vi.advanceTimersByTimeAsync(MIN);
    expect(useStore.getState().gameId).toBe('gYagiz');
  });
});

describe('what is asked of Lichess', () => {
  const rounds = () => fake.asked.filter(x => /^[abw]\d$/.test(x));

  it('the women’s boards only for someone who may sit there, or when they are looked at', async () => {
    star(CARLSEN);
    const { useStore, useEvent } = await bootEvent();
    expect(rounds()).toContain('b1'); // a favourite of the open section may sit on any of its boards
    expect(rounds()).not.toContain('w1');
    useStore.getState().setView('games');
    useEvent.getState().pickSection('rapid-women');
    await vi.advanceTimersByTimeAsync(1000);
    expect(rounds()).toContain('w1');
  });

  it('a live round every few seconds, a finished one once', async () => {
    star(CARLSEN);
    await bootEvent();
    fake.asked = [];
    await vi.advanceTimersByTimeAsync(MIN);
    const n = rounds().filter(x => x === 'a1').length;
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(13);
    for (const id of ['a1', 'b1', 'w1']) fake.boards[id] = fake.boards[id].map(b => ({ ...b, status: '½-½' }));
    for (const t of Object.values(fake.tours)) t.rounds[0] = { ...t.rounds[0], ongoing: false, finished: true };
    await vi.advanceTimersByTimeAsync(MIN);
    fake.asked = [];
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(rounds()).toEqual([]);
  });

  it('nothing during a cool-off, and nothing from a page nobody is looking at', async () => {
    await bootEvent();
    fake.asked = [];
    fake.quiet = 60_000;
    await vi.advanceTimersByTimeAsync(MIN);
    expect(fake.asked).toEqual([]);
    fake.quiet = 0;
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await vi.advanceTimersByTimeAsync(MIN);
    expect(fake.asked).toEqual([]);
    hidden.mockRestore();
    await vi.advanceTimersByTimeAsync(MIN);
    expect(fake.asked.length).toBeGreaterThan(0);
  });
});

describe('favourites', () => {
  it('are kept in the browser for the next visit, sixteen at most', async () => {
    const { useFavourites } = await bootEvent();
    const { ROSTER } = await import('../src/lib/players');
    for (const p of ROSTER.slice(0, 17)) useFavourites.getState().toggle(p, 'list');
    expect(useFavourites.getState().players).toHaveLength(16);
    expect(useFavourites.getState().full).toBe(true);
    useFavourites.getState().toggle(ROSTER[0], 'list');
    expect(useFavourites.getState().full).toBe(false);
    const again = await bootEvent();
    expect(again.useFavourites.getState().players.map(p => p.id)).toEqual(ROSTER.slice(1, 16).map(p => p.id));
  });

  it('a damaged list is read as far as it makes sense', async () => {
    localStorage.setItem('satranc:favourites', JSON.stringify([{ id: '1503014', name: 'Carlsen, Magnus' }, { id: '1503014', name: 'twice' }, { id: 'x' }, null, 5]));
    const { useFavourites } = await bootEvent();
    expect(useFavourites.getState().players.map(p => p.id)).toEqual(['1503014']);
  });
});

describe('a link to a board', () => {
  it('is offered for the event this page is about, and leads back to that board', async () => {
    const { canSharePosition, useStore } = await bootEvent();
    expect(canSharePosition(useStore.getState())).toBe(false); // opened with ?tour=

    fake.tours = { wUgQa6Qd: fake.tours.tA };
    window.history.replaceState(null, '', '/');
    const home = await bootEvent();
    const s = home.useStore.getState();
    expect(home.canSharePosition(s)).toBe(true);
    expect(s.gameId).toBe('gCarlsen');
  });
});

describe('which broadcast the page opens on', () => {
  const at = async (url: string) => {
    window.history.replaceState(null, '', url);
    vi.resetModules();
    const { TOUR_ID, IS_MATCH } = await import('../src/config');
    return [TOUR_ID, IS_MATCH];
  };

  it('is the event, while links to games of the match still open the match', async () => {
    expect(await at('/')).toEqual(['wUgQa6Qd', false]);
    expect(await at('/?internal=1&ref=x.com')).toEqual(['wUgQa6Qd', false]);
    expect(await at('/?parti=3&hamle=24')).toEqual(['qfkdt8mn', true]);
    expect(await at('/?tour=qfkdt8mn')).toEqual(['qfkdt8mn', true]);
    expect(await at('/?oyun=aq4Oqyux.m94y0dnm')).toEqual(['wUgQa6Qd', false]);
  });
});

it('one tournament without a group is a list of its own', async () => {
  fake.tours = { tA: { name: 'Masters', rounds: [roundInfo('a1', 1, T0, { ongoing: true })] } };
  const { useEvent, useStore } = await bootEvent();
  expect(useEvent.getState().sections.map(s => s.name)).toEqual(['Masters']);
  expect(useStore.getState().gameId).toBe('gCarlsen');
});
