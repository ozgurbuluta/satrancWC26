// Keeps an eye on the followed games that are not on the board: how they stand, for the chips and the cards, and
// whether something happened in one of them that is worth a short word.
import { create } from 'zustand';
import { boardsOf, currentRounds, seatOf, turkishPlayers, useEvent } from './eventStore';
import { useFavourites } from './favourites';
import { ALERT_EVERY_MS, observe, pickAlert, standingOf, type AlertKind, type Watched } from './lib/alerts';
import { track } from './lib/analytics';
import { glance, isSmallDevice, scoreOf, type Score } from './lib/engine';
import { sideOf, stateOf, type Board } from './lib/event';
import type { Player } from './lib/players';
import { isHeldBack, useStore } from './store';

export interface Alert {
  /** Changes with every alert, so the same words twice are still two. */
  key: number;
  kind: AlertKind;
  board: Board;
  side: 'white' | 'black';
  player: Player;
  score?: Score;
}

interface AlertState {
  alert: Alert | null;
  /** Takes the alert away. `how` is why. */
  close: (how: 'dismissed' | 'timeout' | 'open') => void;
}

export const useAlert = create<AlertState>((set, get) => ({
  alert: null,
  close: how => {
    const { alert } = get();
    if (!alert) return;
    set({ alert: null });
    if (how !== 'timeout') track(how === 'open' ? 'alert_open' : 'alert_dismiss', { kind: alert.kind });
  },
}));

const watched = new Map<string, Watched>();
/** The position each game was last looked at, and whether that was the closer look. */
const looked = new Map<string, { fen: string; closer: boolean }>();
let lastAlertAt: number | undefined;
let looking = false;
let count = 0;

interface Followed {
  board: Board;
  player: Player;
  side: 'white' | 'black';
}

/** The favourites' games of the current rounds, one entry per game. */
const favouriteGames = (): Followed[] => {
  const { boards, sections, tours } = useEvent.getState();
  const current = currentRounds({ sections, tours });
  const out = new Map<string, Followed>();
  for (const player of useFavourites.getState().players) {
    const seat = seatOf(player.id, current, boards);
    if (seat && !out.has(seat.board.id)) out.set(seat.board.id, { board: seat.board, player, side: seat.side });
  }
  // A game that ended as its round did is still told about after the next round has begun.
  for (const id of watched.keys()) {
    if (out.has(id)) continue;
    const board = Object.values(boards).flat().find(b => b.id === id);
    const player = board && useFavourites.getState().players.find(p => sideOf(board, p.id));
    if (board && player) out.set(id, { board, player, side: sideOf(board, player.id)! });
    else watched.delete(id);
  }
  return [...out.values()];
};

/** Games whose standing is shown somewhere on the page besides the favourites'. */
const shownGames = (): Board[] => {
  const s = useStore.getState();
  if (!s.settings.engine) return [];
  const stars = useFavourites.getState().players;
  // Without favourites the row of chips has the Turkish players. A phone is spared that until their page is open.
  if (s.view !== 'turkish' && (stars.length || isSmallDevice())) return [];
  const { boards, sections, tours, extra } = useEvent.getState();
  const ids = new Set(turkishPlayers(extra).map(p => p.id));
  return currentRounds({ sections, tours })
    .flatMap(c => boardsOf(c.round, boards))
    .filter(b => ids.has(b.white.fideId ?? '') || ids.has(b.black.fideId ?? ''));
};

/** The big board has an engine of its own. */
const isOnBoard = (id: string): boolean => {
  const s = useStore.getState();
  return s.view === 'live' && s.gameId === id;
};

const note = (board: Board, score: Score | undefined) => {
  const w = watched.get(board.id);
  const seen = board.result !== '*' ? (board.result as Watched['now']) : stateOf(board) === 'ahead' ? 'even' : score && standingOf(score, w?.now);
  if (seen) watched.set(board.id, observe(w, seen, Date.now()));
};

/** Looks at the game that has waited longest for it, one at a time. */
const look = async () => {
  if (looking) return;
  const s = useStore.getState();
  const alerts = s.settings.alerts;
  const favourites = favouriteGames();
  const games = [...(alerts || s.settings.engine ? favourites.map(f => f.board) : []), ...shownGames()];
  const next = games.find(b => {
    if (stateOf(b) !== 'live' || isOnBoard(b.id) || isHeldBack(b.id, s)) return false;
    const last = looked.get(b.id);
    if (last?.fen !== b.fen) return true;
    // A change seen once is looked at more closely before it counts.
    return !last.closer && watched.get(b.id)?.pending !== undefined;
  });
  if (!next) return;
  const closer = looked.get(next.id)?.fen === next.fen;
  // to the end of the line: the others get their turn first
  looked.delete(next.id);
  looked.set(next.id, { fen: next.fen, closer });
  looking = true;
  try {
    const score = await glance(next.fen, closer);
    if (score && favourites.some(f => f.board.id === next.id)) note(next, score);
  } finally {
    looking = false;
  }
};

const tell = () => {
  const s = useStore.getState();
  const games = favouriteGames();
  for (const { board } of games) if (stateOf(board) !== 'live' || isOnBoard(board.id)) note(board, scoreOf(board.fen));
  // What is on the board, the viewer can see. What is kept back is not hinted at.
  const silent = (id: string) => isOnBoard(id) || isHeldBack(id, s);
  for (const { board } of games) {
    const w = watched.get(board.id);
    if (w && w.told !== w.now && (silent(board.id) || !s.settings.alerts)) watched.set(board.id, { ...w, told: w.now });
  }
  if (!s.settings.alerts || s.paused || useAlert.getState().alert) return;
  const now = Date.now();
  const found = pickAlert(
    games.flatMap(g => {
      const w = watched.get(g.board.id);
      return w && !silent(g.board.id) ? [{ id: g.board.id, side: g.side, watched: w, game: g }] : [];
    }),
    now,
    lastAlertAt,
  );
  if (!found) return;
  lastAlertAt = now;
  watched.set(found.id, { ...found.watched, told: found.watched.now });
  const { board, player, side } = found.game;
  useAlert.setState({ alert: { key: ++count, kind: found.kind, board, player, side, score: board.result === '*' ? scoreOf(board.fen) : undefined } });
  track('alert_show', { kind: found.kind });
};

let started = false;

/** Starts watching. Called once, on an event; it does nothing while nobody is looking at the page. */
export const startWatching = () => {
  if (started) return;
  started = true;
  const visible = () => document.visibilityState === 'visible';
  // Small devices get a longer breath between two looks.
  window.setInterval(() => visible() && void look(), isSmallDevice() ? 700 : 300);
  window.setInterval(() => visible() && tell(), 1000);
};

export { ALERT_EVERY_MS };
