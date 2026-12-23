import { vi } from 'vitest';
import type { RoundInfo } from '../src/lib/lichess';

/** A fake event the tests drive by hand: two competitions, the open one cut in two, as Lichess has it. */

export const T0 = Date.UTC(2026, 11, 26, 11, 5, 0);
export const MIN = 60_000;
export const CARLSEN = { name: 'Carlsen, Magnus', title: 'GM', rating: 2824, fideId: 1503014, fed: 'NOR' };
export const NEPO = { name: 'Nepomniachtchi, Ian', title: 'GM', rating: 2740, fideId: 4168119, fed: 'FID' };
export const YAGIZ = { name: 'Erdogmus, Yagiz Kaan', title: 'GM', rating: 2536, fideId: 44599790, fed: 'TUR' };
export const EDIZ = { name: 'Gurel, Ediz', title: 'GM', rating: 2539, fideId: 44507356, fed: 'TUR' };
export const other = (n: number) => ({ name: `Player${n}, A`, rating: 2500 - n, fideId: 9000000 + n, fed: 'GER' });

type P = typeof CARLSEN | ReturnType<typeof other>;
export interface FakeBoard {
  id: string;
  white: P;
  black: P;
  sans?: string[];
  status?: string;
  fen?: string;
  lastMove?: string;
  thinkTime?: number;
  clocks?: [number, number];
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const fake = {
  tours: {} as Record<string, { name: string; rounds: RoundInfo[] }>,
  boards: {} as Record<string, FakeBoard[]>,
  asked: [] as string[],
  feeds: new Map<string, (pgn: string, via: 'stream' | 'poll') => void>(),
  quiet: 0,
};

export const roundInfo = (id: string, n: number, startsAt: number, flags: Partial<RoundInfo> = {}): RoundInfo => ({ id, name: `Round ${n}`, slug: `round-${n}`, url: '', startsAt, ...flags });

/** The PGN of a board, as the feed and the single-game address send it. */
export const pgnOf = (roundId: string, b: FakeBoard): string => {
  const result = b.status === '½-½' ? '1/2-1/2' : (b.status ?? '*');
  const body = (b.sans ?? []).map((san, i) => `${i % 2 ? `${(i + 1) / 2}...` : `${i / 2 + 1}.`} ${san} { [%clk 0:14:${String(59 - i).padStart(2, '0')}] }`).join(' ');
  return `[Event "Test"]\n[Round "1.1"]\n[White "${b.white.name}"]\n[Black "${b.black.name}"]\n[Result "${result}"]\n[WhiteFideId "${b.white.fideId}"]\n[BlackFideId "${b.black.fideId}"]\n[TimeControl "15 mins + 10 secs increment"]\n[GameURL "https://lichess.org/broadcast/t/r/${roundId}/${b.id}"]\n\n${body} ${result}\n\n\n`;
};

export const resetFake = () => {
  fake.tours = {
    tA: { name: 'Rapid | Open | Boards 1-30', rounds: [roundInfo('a1', 1, T0, { ongoing: true }), roundInfo('a2', 2, T0 + 60 * MIN)] },
    tB: { name: 'Rapid | Open | Boards 31+', rounds: [roundInfo('b1', 1, T0, { ongoing: true }), roundInfo('b2', 2, T0 + 60 * MIN)] },
    tW: { name: 'Rapid | Women', rounds: [roundInfo('w1', 1, T0, { ongoing: true }), roundInfo('w2', 2, T0 + 60 * MIN)] },
  };
  fake.boards = {};
  fake.asked = [];
  fake.feeds.clear();
  fake.quiet = 0;
};

export const loadEvent = async () => {
  vi.resetModules();
  vi.doMock('../src/lib/lichess', () => ({
    quietFor: () => fake.quiet,
    getTournament: async (id: string) => {
      fake.asked.push(id);
      const t = fake.tours[id];
      return {
        tour: { id, name: t.name, slug: '', url: '' },
        rounds: t.rounds.map(r => ({ ...r })),
        group: { id: 'g', name: 'World Rapid & Blitz', tours: Object.entries(fake.tours).map(([tid, x]) => ({ id: tid, name: x.name })) },
      };
    },
    getRoundJson: async (id: string) => {
      fake.asked.push(id);
      const info = Object.values(fake.tours).flatMap(t => t.rounds).find(r => r.id === id);
      return {
        round: info,
        games: (fake.boards[id] ?? []).map(b => ({
          id: b.id,
          name: '',
          fen: b.fen ?? START,
          lastMove: b.lastMove,
          thinkTime: b.thinkTime,
          status: b.status ?? '*',
          players: [
            { ...b.white, clock: (b.clocks?.[0] ?? 900) * 100 },
            { ...b.black, clock: (b.clocks?.[1] ?? 900) * 100 },
          ],
        })),
      };
    },
    getGamePgn: async (roundId: string, gameId: string) => {
      fake.asked.push(`${roundId}/${gameId}`);
      return pgnOf(roundId, fake.boards[roundId].find(b => b.id === gameId)!);
    },
    getTournamentPgn: async () => '',
    getRoundPgn: async () => '',
    followRound: (roundId: string, onPgn: (pgn: string, via: 'stream' | 'poll') => void, onStatus: (s: string) => void) => {
      fake.asked.push(`stream:${roundId}`);
      fake.feeds.set(roundId, onPgn);
      onStatus('live');
      return () => void fake.feeds.delete(roundId);
    },
  }));
  vi.doMock('../src/lib/streams', async importOriginal => ({
    ...(await importOriginal<typeof import('../src/lib/streams')>()),
    fetchStreamFeeds: async () => ({}),
  }));
  vi.doMock('../src/lib/sound', () => ({ playMove: () => undefined, unlockAudio: () => undefined }));
  const event = await import('../src/eventStore');
  const store = await import('../src/store');
  const favourites = await import('../src/favourites');
  return { ...event, ...store, ...favourites };
};

/** Opens the page on the event and lets the first round of questions be answered. */
export const bootEvent = async (settleMs = 4000) => {
  const mod = await loadEvent();
  mod.useStore.getState().init();
  mod.startEvent();
  await vi.advanceTimersByTimeAsync(settleMs);
  return mod;
};
