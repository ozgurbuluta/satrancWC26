import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, game, HOUR, ITALIAN, push, R1, resetWorld, round, world } from './helpers';

// A move that reaches the page late. When a move is seen is taken as when it
// was played, and the clock of the player to move runs from there. That holds
// for a move the push stream hands to a page in front. It does not hold for a
// move that reached a tab in the background, or one just back from it, or one
// the slow poll found: then Lichess is asked how long ago it was played.
// Özgür, 29 November: "when the move changed when I was on a different tab,
// the clock was not updated, I needed to refresh the page".

const T0 = Date.UTC(2026, 10, 29, 15, 0, 0);
let visibility: 'visible' | 'hidden' = 'visible';
const show = (state: 'visible' | 'hidden') => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  localStorage.clear();
  window.history.replaceState(null, '', '/?tour=qfkdt8mn');
  resetWorld();
  world.rounds = [round(R1, 1, T0 - HOUR, { ongoing: true })];
  world.defaultRoundId = R1;
  world.thinkGameId = 'g1';
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

afterEach(() => {
  delete (document as unknown as Record<string, unknown>).visibilityState;
  vi.useRealTimers();
});

const moves = (n: number) => game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, n) });
/** Opens the match with four moves played, the last of them `ago` seconds ago by Lichess' word. */
const open = async (ago: number) => {
  world.thinkTime = ago;
  const mod = await boot();
  push(R1, moves(4));
  await vi.advanceTimersByTimeAsync(0);
  return mod;
};
/** The clock of the player to move and the time they have been on the move, as the player bar would show them. */
const running = (mod: Awaited<ReturnType<typeof boot>>) => {
  const g = mod.selectGameData(mod.useStore.getState())!;
  const now = mod.clocksAt(g, g.plies.length, true, 0);
  const still = mod.clocksAt(g, g.plies.length, false, 0);
  return { side: now.running, thinking: Math.round(now.thinking ?? -1), spent: Math.round(still[now.running!]! - now[now.running!]!), plies: g.plies.length };
};

describe('a move that was played while the page was in the background', () => {
  it('found on coming back: the clock runs from when it was played, not from the return', async () => {
    const mod = await open(10);
    expect(running(mod)).toMatchObject({ side: 'white', thinking: 10, plies: 4 });

    // another tab for five minutes; the browser holds this one's stream back
    show('hidden');
    await vi.advanceTimersByTimeAsync(300_000);
    // back: the move was played 200 seconds ago, and the page hears of it only now
    world.thinkTime = 200;
    show('visible');
    push(R1, moves(5), 'poll');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toEqual({ side: 'black', thinking: 200, spent: 200, plies: 5 });
    await vi.advanceTimersByTimeAsync(7000);
    expect(running(mod)).toMatchObject({ thinking: 207, spent: 207 });
  });

  it('handed over late by the stream once the tab is in front again', async () => {
    const mod = await open(10);
    show('hidden');
    await vi.advanceTimersByTimeAsync(120_000);
    world.thinkTime = 90;
    show('visible');
    await vi.advanceTimersByTimeAsync(2000);
    push(R1, moves(5), 'stream'); // what the browser had held back
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 90, plies: 5 });
  });

  it('arriving while the tab is still in the background', async () => {
    const mod = await open(10);
    show('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    world.thinkTime = 25; // the browser was slow to hand it over
    push(R1, moves(5), 'stream');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 25 });
  });

  it('with no move in the meantime, coming back asks again and keeps the count right', async () => {
    const mod = await open(10);
    show('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(running(mod)).toMatchObject({ side: 'white', thinking: 70, plies: 4 });
    world.thinkTime = 70;
    show('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'white', thinking: 70, plies: 4 });
  });
});

describe('an answer about another move', () => {
  it('is not used: the think time must be for the move this page has as the last one', async () => {
    const mod = await open(10);
    const fenAfter = (n: number) => mod.selectGameData(mod.useStore.getState())!.plies[n - 1].fen;
    const stale = fenAfter(4);
    show('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    show('visible');
    await vi.advanceTimersByTimeAsync(1000);
    // Lichess' answer is still about the move before: 500 seconds would be wrong for the new one
    world.thinkTime = 500;
    world.thinkFen = stale;
    push(R1, moves(5), 'poll');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 0, plies: 5 });
    // it is asked once more a little later, and by then the answer is about this move
    world.thinkTime = 34;
    world.thinkFen = fenAfter(5);
    await vi.advanceTimersByTimeAsync(4000);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 34 });
  });
});

describe('a move that the page sees as it is played', () => {
  it('found by the slow poll, which the stream missed: Lichess is asked', async () => {
    const mod = await open(10);
    await vi.advanceTimersByTimeAsync(30_000);
    world.thinkTime = 18; // the poll comes round every twenty seconds
    push(R1, moves(5), 'poll');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 18 });
  });

  it('handed over by the stream to a page in front: the moment it arrives is the moment, and nothing is asked', async () => {
    const mod = await open(10);
    await vi.advanceTimersByTimeAsync(30_000);
    world.thinkTime = 999; // would show if it were asked for
    push(R1, moves(5), 'stream');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 0 });
    await vi.advanceTimersByTimeAsync(4000);
    expect(running(mod)).toMatchObject({ thinking: 4, spent: 4 });
  });

  it('long after coming back, a move by the stream is again taken as played when it arrives', async () => {
    const mod = await open(10);
    show('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    world.thinkTime = 70;
    show('visible');
    await vi.advanceTimersByTimeAsync(60_000);
    world.thinkTime = 999;
    push(R1, moves(5), 'stream');
    await vi.advanceTimersByTimeAsync(0);
    expect(running(mod)).toMatchObject({ side: 'black', thinking: 0 });
  });
});
