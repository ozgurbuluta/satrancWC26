import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PlayerBar } from '../src/components/PlayerBar';
import { ProfileDialog, ScheduleView, StandingsView } from '../src/components/Tournament';
import { BoardPairing, GamesView, QuickBar, TurkishView } from '../src/components/EventViews';
import { ViewNav } from '../src/components/Header';
import { useEvent } from '../src/eventStore';
import { useBoardStart } from '../src/useProgramme';
import { useStore } from '../src/store';
import { boardsFrom, sectionsOf } from '../src/lib/event';
import { CARLSEN, EDIZ, roundInfo } from './event.helpers';

vi.mock('../src/config', async read => {
  const config = await read<typeof import('../src/config')>();
  return { ...config, TOUR_ID: config.EVENT_TOUR_ID, IS_MATCH: false };
});

const date = Date.UTC(2026, 11, 26, 11);
const first = roundInfo('ra', 1, date, { finished: true });
const second = roundInfo('rb', 2, date + 80 * 60_000, { ongoing: true });
const open = vi.fn();
const published = { round: 1, rows: [
  { rank: 1, seed: 91, name: EDIZ.name, fed: 'TUR', rating: EDIZ.rating, points: 1 },
  { rank: 2, seed: 1, name: CARLSEN.name, fed: 'NOR', rating: CARLSEN.rating, points: 0 },
] };

let root: Root;
let host: HTMLDivElement;
function Views() {
  const view = useStore(s => s.view);
  return <><ProfileDialog /><ViewNav bottom />{view === 'schedule' ? <ScheduleView /> : view === 'standings' ? <StandingsView /> : view === 'games' ? <GamesView /> : null}</>;
}
const click = async (selector: string) => {
  const target = host.querySelector<HTMLButtonElement>(selector);
  expect(target, selector).toBeTruthy();
  await act(async () => target!.click());
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ table: published }) })));
  open.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const tour = { id: 'a', name: 'Rapid | Open', slug: 'rapid', url: '' };
  useStore.setState({ view: 'schedule', gameId: undefined, paused: false, resultVisible: false, rounds: [], roundId: undefined, settings: { ...useStore.getState().settings, delaySec: 0, spoilerShield: false, gamesAsList: null, lang: 'tr' } });
  useEvent.setState({ ready: true, profile: undefined, resultPlayer: undefined, sectionId: undefined, roundN: undefined,
    sections: sectionsOf([tour]), tours: { a: { tour, rounds: [first, second] } }, open,
    boards: {
      ra: boardsFrom({ round: first, games: [{ id: 'game-A', name: '', players: [CARLSEN, EDIZ], status: '0-1' }] }, 'a', 1, date),
      rb: boardsFrom({ round: second, games: [{ id: 'game-B', name: '', players: [EDIZ, CARLSEN], status: '½-½' }] }, 'a', 1, date),
    },
  });
  await act(async () => root.render(<Views />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('keeps the original pairing on a replay and links to that round, even with a different competition selected', async () => {
  const { boards } = useEvent.getState();
  await act(async () => {
    useEvent.setState({ sectionId: 'rapid-women', roundN: 2, boards: {
      ...boards, ra: [{ ...boards.ra[0], no: 36 }], rb: [{ ...boards.rb[0], no: 114 }],
    } });
    useStore.setState({ view: 'live', roundId: 'ra', gameId: 'game-A' });
    root.render(<><BoardPairing /><QuickBar /><TurkishView /></>);
  });
  const label = (selector: string) => host.querySelector(selector + ' .pairing-label')?.textContent;
  expect(label('.board-pairing')).toBe('1. tur · 36. masa');
  expect(label('.quick')).toBe('2. tur · 114. masa');
  expect(label('.followed-game')).toBe('2. tur · 114. masa');
  await click('.board-pairing');
  expect(useStore.getState().view).toBe('games');
  expect(useEvent.getState()).toMatchObject({ sectionId: 'rapid-open', roundN: 1 });
  await act(async () => {
    useStore.setState({ settings: { ...useStore.getState().settings, lang: 'en' } });
    root.render(<Views />);
  });
  expect(label('.board-line')).toBe('Round 1 · Board 36');
  await click('.line-side.black .player-link');
  const history = [...host.querySelectorAll('dialog button.record-row')];
  expect(history.map(row => row.querySelector('.record-board')?.textContent)).toEqual(['Board 114', 'Board 36']);
  expect(history[0]?.getAttribute('aria-label')).toContain('Round 2, Board 114');
});

it('never carries a previous board number over to a player with no pairing', async () => {
  const { boards } = useEvent.getState();
  await act(async () => {
    useEvent.setState({ boards: { ...boards, rb: [] } });
    useStore.setState({ view: 'standings', roundId: 'rb', gameId: 'game-A' });
  });
  expect(host.querySelector('.rank-seat')).toBeNull();
  await click('button.rank-grid');
  expect(host.querySelector('.record-row.idle .record-board')).toBeNull();
  expect(host.querySelector('button.record-row .record-board')?.textContent).toBe('1. masa');
  await act(async () => { root.render(<BoardPairing />); });
  expect(host.querySelector('.board-pairing')).toBeNull();
});

it('finds a table by number in either game layout without renumbering the results', async () => {
  const { boards } = useEvent.getState();
  await act(async () => {
    useEvent.setState({ boards: { ...boards, rb: [...boards.rb, { ...boards.rb[0], id: 'another', no: 31 }] } });
    useStore.setState({ view: 'games', settings: { ...useStore.getState().settings, gamesAsList: true } });
  });
  const input = host.querySelector<HTMLInputElement>('#games-search')!;
  const search = (query: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await search('31');
  expect(host.querySelectorAll('.board-line')).toHaveLength(1);
  expect(host.querySelector('.line-no')?.textContent).toBe('2. tur · 31. masa');
  await click('.layout-pick button:first-child');
  await search('Masa 31');
  expect(host.querySelector('.card-meta')?.textContent).toContain('2. tur · 31. masa');
  await search('3');
  expect(host.querySelector('.board-card')).toBeNull();
  await search('Gürel');
  expect(host.querySelectorAll('.board-card')).toHaveLength(2);
});

it('opens the correct round, then its results and the player’s original game, on mobile navigation', async () => {
  expect(host.querySelectorAll('.date-row button')).toHaveLength(5);
  await click('.date-row button:first-child');
  expect(host.querySelector('time')?.textContent).toBe('14:00');
  await click('button.pairing');
  expect(useEvent.getState().roundN).toBe(1);
  expect(host.querySelector('.line-mid')?.textContent).toBe('0–1');
  await click('.round-summary button');
  expect(host.querySelector('.rank-line b')?.textContent).toBe('Ediz Gürel');
  expect(host.querySelector('.rank-line strong')?.textContent).toBe('1');
  expect(host.querySelector('.rank-line .rank-seat')?.textContent).toBe('2. tur · 1. masa');
  await click('.rank-switch button:last-child');
  expect(host.querySelector('.rank-line strong')?.textContent).toBe('1½');
  await click('button.rank-grid');
  expect(host.querySelectorAll('button.record-row')).toHaveLength(2);
  expect(host.querySelector('button.record-row')?.textContent).toContain('Siyah');
  expect(host.querySelector('button.record-row .record-elo')?.textContent).toBe(String(CARLSEN.rating));
  expect(host.querySelector('button.record-row .inline-elo')?.textContent).toBe('Elo ' + CARLSEN.rating);
  expect(host.querySelector('button.record-row')?.getAttribute('aria-label')).toContain('Magnus Carlsen, Elo ' + CARLSEN.rating);
  expect(host.querySelector('button.record-row')?.textContent).toContain('Kazandı');
  expect(host.textContent).toContain('Berabere');
  await click('button.record-row');
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'game-A', roundId: 'ra' }), 'manual', String(EDIZ.fideId));
  expect(useStore.getState().view).toBe('live');
});

it('uses the same official start for a delayed broadcast in the calendar, games, player record and board', async () => {
  const delayed = { ...first, startsAt: date + 5 * 60_000 };
  await act(async () => {
    const tour = useEvent.getState().tours.a;
    useEvent.setState({ tours: { a: { ...tour, rounds: [delayed, second] } } });
    useStore.setState({ rounds: [delayed], roundId: delayed.id });
  });
  await click('.date-row button:first-child');
  expect(host.querySelector('time')?.textContent).toBe('14:00');
  await click('button.pairing');
  expect(host.querySelector('.round-btn.active')?.getAttribute('title')).toContain('14:00 · İstanbul saati');
  await click('.round-summary button');
  await click('button.rank-grid');
  expect(host.querySelector('.record-when small')?.textContent).toContain('14:00');
  function BoardStart() {
    return <output>{useBoardStart()}</output>;
  }
  await act(async () => root.render(<BoardStart />));
  expect(host.textContent).toBe(String(date));
  expect(useEvent.getState().tours.a.rounds[0].startsAt).toBe(date + 5 * 60_000);
});

it('keeps the English view and hides results under spoiler protection', async () => {
  await act(async () => { useStore.setState({ settings: { ...useStore.getState().settings, spoilerShield: true, lang: 'en' } }); });
  await click('button[aria-label="Standings"]');
  expect(host.textContent).toContain('hidden to avoid spoilers');
  expect(host.querySelector('.rank-line strong')?.textContent).toBe('–');
  await click('button.rank-grid');
  expect(host.querySelector('.record-stats')).toBeNull();
  expect(host.querySelector('.official-total')).toBeNull();
  expect(host.querySelector('button.record-row .game-outcome')?.textContent).toContain('Hidden');
  await click('.tour-line .text-action');
  expect(host.querySelector('button.rank-grid')).toBeTruthy();
});

async function renderBoard() {
  const board = useEvent.getState().boards.rb[0];
  const game = { ...board, round: '2.1', initialFen: board.fen, plies: [], resultSeenAt: 0 };
  await act(async () => {
    useStore.setState({ view: 'live', gameId: game.id, roundId: board.roundId, games: { [game.id]: game }, resultVisible: true });
    useEvent.setState({ sectionId: 'rapid-women' });
    root.render(<>
      {(['black', 'white'] as const).map(color => <PlayerBar key={color} game={game} color={color}
        player={game[color]} shown={0} atLiveEdge={true}
        captured={color === 'black' ? ['b', 'n', 'p', 'p'] : ['r', 'p', 'p']} lead={color === 'black' ? 1 : -1} />)}
      <ProfileDialog />
    </>);
  });
}

it('uses the board artwork in the captured colour for every piece, including pawns', async () => {
  await renderBoard();
  const captures = (side: string) => [...host.querySelectorAll(`.player-${side} .captured .cg-wrap piece`)].map(p => p.className);
  expect(captures('black')).toEqual(['bishop white', 'knight white', 'pawn white', 'pawn white']);
  expect(captures('white')).toEqual(['rook black', 'pawn black', 'pawn black']);
  expect(host.querySelector('.player-black .captured')?.textContent).toBe('+1');
  expect(host.querySelector('.player-white .captured')?.textContent).toBe('');
});

it('keeps both tournament scores separate from Elo and the individual game result', async () => {
  await renderBoard();
  const bars = [...host.querySelectorAll('.player-bar')];
  expect(bars.map(b => b.querySelector('.tour-points')?.textContent)).toEqual(['½puan', '1½puan']);
  expect(bars.map(b => b.querySelector('.outcome')?.textContent)).toEqual(['½', '½']);
  expect(bars[1].querySelector('.rating')?.textContent).toBe(String(EDIZ.rating));
  await click('.player-link[aria-label^="Ediz"]');
  expect(host.querySelector('dialog[open] .profile-top')?.textContent).toContain('Hızlı Açık');
  expect(host.querySelector('dialog .official-total b')?.textContent).toContain('1½');
  expect(host.querySelector('dialog .record-row[aria-current]')?.textContent).toContain('Berabere');
  expect(host.querySelector('dialog .record-row:last-child')?.textContent).toContain('Kazandı');
  expect(host.querySelector('dialog .record-row:last-child .record-elo')?.textContent).toBe(String(CARLSEN.rating));
  expect(useStore.getState().view).toBe('live');
  expect(useStore.getState().gameId).toBe('game-B');
  await click('dialog button[aria-label="Kapat"]');
  expect(host.querySelector('dialog')).toBeNull();
  expect(open).not.toHaveBeenCalled();
  await click('.player-link[aria-label^="Magnus"]');
  expect(host.querySelector('dialog .record-row:last-child')?.textContent).toContain('Kaybetti');
  expect(host.querySelector('dialog .record-row:last-child .record-elo')?.textContent).toBe(String(EDIZ.rating));
  await click('dialog .record-row:last-child');
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'game-A', roundId: 'ra' }), 'manual', String(CARLSEN.fideId));
  expect(host.querySelector('dialog')).toBeNull();
});

it('keeps the spoiler shield and the stream delay when checking player names', async () => {
  await renderBoard();
  await act(async () => { useStore.setState({ resultVisible: false, settings: { ...useStore.getState().settings, delaySec: 10 } }); });
  expect(host.querySelector('.tour-points')).toBeNull();
  await click('.player-link');
  expect(host.querySelector('dialog .record-row[aria-current]')?.textContent).toContain('Gizli');
  expect(host.querySelector('dialog .official-total')).toBeNull();
  await act(async () => { useStore.setState({ settings: { ...useStore.getState().settings, lang: 'en', spoilerShield: true, delaySec: 0 } }); });
  expect(host.querySelector('.tour-points')).toBeNull();
  expect(host.querySelector('dialog .record-row:last-child')?.textContent).toContain('Hidden');
  expect(host.querySelector('dialog .record-stats')).toBeNull();
});

it('opens results from either name in pairings and keeps the game button independent', async () => {
  await click('.date-row button:first-child');
  await click('button.pairing');
  expect([...host.querySelectorAll('.board-line .tour-points')].map(x => x.textContent)).toEqual(['0', '1']);
  expect(host.querySelector('.line-side.black .pair-elo')?.textContent).toBe('Elo ' + EDIZ.rating);
  await click('.line-side.black .player-link');
  expect(host.querySelector('dialog h2')?.textContent).toContain('Ediz Gürel');
  expect(open).not.toHaveBeenCalled();
  await click('.profile-top button');
  await act(async () => { useStore.setState({ settings: { ...useStore.getState().settings, gamesAsList: false } }); });
  expect(host.querySelector('.side-row .pair-elo')?.textContent).toBe('Elo ' + EDIZ.rating);
  await click('.side-row .player-link');
  expect(host.querySelector('dialog h2')?.textContent).toContain('Ediz Gürel');
  await click('.profile-top button');
  await click('.card-open');
  expect(open).toHaveBeenCalledOnce();
});
