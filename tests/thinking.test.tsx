import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, game, HOUR, ITALIAN, push, R1, resetWorld, round, world } from './helpers';

// The time the player to move has spent on this move, beside the clock that is running.

const T0 = Date.UTC(2026, 10, 29, 15, 0, 0);
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  localStorage.clear();
  window.history.replaceState(null, '', '/?tour=qfkdt8mn');
  resetWorld();
  world.rounds = [round(R1, 1, T0 - HOUR, { ongoing: true })];
  world.defaultRoundId = R1;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

/** Both player bars as the app mounts them, for the open game. */
const mount = async () => {
  const mod = await boot();
  const { PlayerBar } = await import('../src/components/PlayerBar');
  const Host = () => {
    const g = mod.useStore(mod.selectGameData);
    const shown = mod.useStore(mod.selectShownPly);
    const atLiveEdge = mod.useStore(s => s.viewPly === null);
    if (!g) return null;
    return (
      <>
        {(['black', 'white'] as const).map(color => (
          <PlayerBar key={color} game={g} color={color} player={g[color]} shown={shown} atLiveEdge={atLiveEdge} captured={[]} lead={0} />
        ))}
      </>
    );
  };
  await act(() => root.render(<Host />));
  return mod;
};
const thinking = () => [...host.querySelectorAll('.player-bar')].map(bar => bar.querySelector('.thinking-time')?.textContent ?? null);
const clocks = () => [...host.querySelectorAll('.player-bar .clock')].map(c => c.textContent);
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe('clocksAt', () => {
  it('says how long the side to move has been on this move, where the time of the last move is known', async () => {
    const { clocksAt, useStore, selectGameData } = await boot();
    push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 4) }));
    push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })); // seen as it was played
    const g = selectGameData(useStore.getState())!;
    vi.setSystemTime(T0 + 42_000);
    const now = clocksAt(g, 5, true, 0);
    expect(now.running).toBe('black');
    expect(now.thinking).toBe(42);
    // the clock has lost exactly what the count has gained
    expect(clocksAt(g, 5, false, 0).black! - now.black!).toBe(42);
    // a viewer who delays the board to match a video sees the move later, and the count with it
    expect(clocksAt(g, 5, true, 30).thinking).toBe(12);
    expect(clocksAt(g, 5, true, 60).thinking).toBe(0);
  });

  it('says nothing where that time is not known, or where no clock is running', async () => {
    const { clocksAt, useStore, selectGameData } = await boot();
    // five moves that were already played when the page opened
    push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) }));
    const g = selectGameData(useStore.getState())!;
    vi.setSystemTime(T0 + 42_000);
    expect(g.plies[4].seenAt).toBe(0);
    expect(clocksAt(g, 5, true, 0)).toMatchObject({ running: 'black', thinking: undefined });
    expect(clocksAt(g, 5, false, 0).thinking).toBeUndefined();
    expect(clocksAt(g, 0, true, 0).thinking).toBeUndefined();
  });
});

describe('the thinking time in the player bar', () => {
  it('is shown only for the player to move, and counts up while the clock counts down', async () => {
    await mount();
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 4) })));
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })));
    // Black (Gukesh, the bar on top) is to move
    expect(thinking()).toEqual(['0:00', null]);
    const before = clocks();
    await tick(65_000);
    expect(thinking()).toEqual(['1:05', null]);
    expect(clocks()[1]).toBe(before[1]); // the other clock stands still
    expect(clocks()[0]).not.toBe(before[0]);
    const bar = host.querySelector('.player-bar.is-running')!;
    // the time alone is written; the word is there for a screen reader only
    expect(bar.querySelector('.thinking-label')!.textContent).toBe('düşünüyor');
    expect(bar.querySelector('.thinking-label')!.className).toContain('visually-hidden');
    expect(bar.querySelector('.thinking')!.getAttribute('title')).toBe('Bu hamlede düşündüğü süre');
    // it stands just before the clock
    expect(bar.querySelector('.thinking')!.nextElementSibling!.className).toMatch(/^clock /);
  });

  it('starts again for the other player when the move is played', async () => {
    await mount();
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 4) })));
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })));
    await tick(65_000);
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 6) })));
    expect(thinking()).toEqual([null, '0:00']);
    await tick(7_000);
    expect(thinking()).toEqual([null, '0:07']);
  });

  it('starts from what Lichess reports for a move that was played before the page opened', async () => {
    world.thinkTime = 754;
    world.thinkGameId = 'g1';
    await mount();
    // five moves that were already played: when the last of them was played is asked of Lichess
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })));
    await tick(1000);
    const shown = thinking();
    expect(shown[1]).toBeNull();
    // 754 seconds is 12:34, and a second has passed since
    expect(shown[0]).toBe('12:35');
  });

  it('shows nothing for such a move when Lichess does not say', async () => {
    await mount();
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })));
    await tick(5000);
    // the clock is marked as running, but nothing is counted from the moment the page opened
    expect(host.querySelector('.player-bar.is-running')).not.toBeNull();
    expect(thinking()).toEqual([null, null]);
  });

  it('is not shown on an earlier move, while paused, or once the game is over', async () => {
    const mod = await mount();
    const s = () => mod.useStore.getState();
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 4) })));
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5) })));
    expect(thinking()).toEqual(['0:00', null]);
    await act(async () => s().setViewPly(3));
    expect(thinking()).toEqual([null, null]);
    await act(async () => s().setViewPly(null));
    expect(thinking()).toEqual(['0:00', null]);
    await act(async () => s().pause());
    expect(thinking()).toEqual([null, null]);
    await act(async () => s().resume());
    expect(thinking()).toEqual(['0:00', null]);
    await act(async () => push(R1, game({ round: 1, id: 'g1', sans: ITALIAN.slice(0, 5), result: '1/2-1/2' })));
    await tick(1000);
    expect(thinking()).toEqual([null, null]);
  });
});
