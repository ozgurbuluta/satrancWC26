import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Answer = { status?: number; body?: string };
let asked: string[] = [];
let open = 0;
let most = 0;
let answers: Record<string, Answer> = {};

const load = async () => {
  vi.resetModules();
  return import('../src/lib/lichess');
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 26, 11, 0, 0));
  asked = [];
  answers = {};
  open = most = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url.replace('https://lichess.org', ''));
    most = Math.max(most, ++open);
    await new Promise(r => setTimeout(r, 100));
    open--;
    const a = answers[url.replace('https://lichess.org', '')] ?? {};
    return new Response(a.body ?? '{}', { status: a.status ?? 200 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('asking Lichess', () => {
  it('asks one thing at a time, and what the viewer has just asked for first', async () => {
    const { getTournament, getRoundJson, getGamePgn } = await load();
    void getTournament('a');
    void getRoundJson('r1');
    void getRoundJson('r2');
    void getGamePgn('r3', 'g', true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(most).toBe(1);
    expect(asked).toEqual(['/api/broadcast/a', '/api/study/r3/g.pgn', '/api/broadcast/-/-/r1', '/api/broadcast/-/-/r2']);
  });

  it('is silent for a full minute after a refusal, then asks again', async () => {
    const { getRoundJson, quietFor } = await load();
    answers['/api/broadcast/-/-/r1'] = { status: 429, body: '{"error":"Too many requests"}' };
    const first = getRoundJson('r1').catch(e => String(e));
    await vi.advanceTimersByTimeAsync(200);
    expect(await first).toMatch(/429/);
    expect(quietFor()).toBeGreaterThan(59_000);
    const during = getRoundJson('r2').catch(e => String(e));
    await vi.advanceTimersByTimeAsync(200);
    expect(await during).toMatch(/waiting/);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    const after = getRoundJson('r2');
    await vi.advanceTimersByTimeAsync(200);
    await expect(after).resolves.toEqual({});
  });

  it('waits only a moment when too many requests were open at once', async () => {
    const { getRoundJson, quietFor } = await load();
    answers['/api/broadcast/-/-/r1'] = { status: 429, body: 'Please only run 2 request(s) at a time' };
    void getRoundJson('r1').catch(() => undefined);
    await vi.advanceTimersByTimeAsync(200);
    expect(quietFor()).toBeGreaterThan(0);
    expect(quietFor()).toBeLessThan(5_000);
  });

  it('a request that fails or hangs does not hold up the next one', async () => {
    const { getRoundJson } = await load();
    vi.stubGlobal('fetch', (url: string, init: { signal: AbortSignal }) => {
      asked.push(url);
      return asked.length === 1 ? new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted')))) : Promise.resolve(new Response('{"ok":1}'));
    });
    const hung = getRoundJson('r1').catch(e => String(e));
    const next = getRoundJson('r2');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await hung).toMatch(/abort/);
    await expect(next).resolves.toEqual({ ok: 1 });
  });
});
