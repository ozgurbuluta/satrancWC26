// The event around the open game: its competitions and rounds, what is on every board, and which board to turn to.
//
// Lichess is asked one thing at a time. What is asked next is whatever is most overdue among the few rounds that
// matter now: the one being looked at, and the current rounds in which a followed player may sit.
import { create } from 'zustand';
import { AUTO_SWITCH_SEC, isClockUnsure, useStore, type OpenedBy } from './store';
import { FORCED_ROUND_ID, LINKED_BOARD, TOUR_ID } from './config';
import { useFavourites } from './favourites';
import { boardsFrom, currentRound, currentSections, roundsOf, sectionsOf, sideOf, stateOf, type Board, type EventRound, type Section } from './lib/event';
import { getRoundJson, getTournament, quietFor, type TournamentInfo } from './lib/lichess';
import { ROSTER, rosterPlayer, type Player } from './lib/players';

export interface EventState {
  /** The competitions are known, and the boards of the rounds that matter now have been read once. */
  ready: boolean;
  failed: boolean;
  name: string;
  sections: Section[];
  tours: Record<string, TournamentInfo>;
  /** Boards by Lichess round. */
  boards: Record<string, Board[]>;
  /** The competition and the round picked in the list of games. Nothing picked: the current ones. */
  sectionId?: string;
  /** Player whose complete record is open in the standings. */
  resultPlayer?: Player;
  /** A quick look at a player's games, without navigating away or moving the board. */
  profile?: { player: Player; sectionId: string; gameId: string };
  roundN?: number;
  /** FIDE id of the player whose games the board follows from round to round. */
  anchor?: string;
  /** Players seen at a board who are on no starting list. */
  extra: Record<string, Player>;
  pickSection: (id: string) => void;
  pickRound: (n: number | undefined) => void;
  /** Puts a board on the main board. `anchor` is the player it was opened for. */
  open: (board: Board, how: OpenedBy, anchor?: string) => void;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** When each thing was last asked for, answered or not. */
const askedAt = new Map<string, number>();
/** Rounds that were read once every game in them was over: nothing more can happen there. */
const settled = new Set<string>();

export const useEvent = create<EventState>((set, get) => ({
  ready: false,
  failed: false,
  name: '',
  sections: [],
  tours: {},
  boards: {},
  extra: {},
  pickSection: id => set({ sectionId: id, roundN: undefined, resultPlayer: undefined }),
  pickRound: n => set({ roundN: n }),
  open: (board, how, anchor) => {
    const tour = get().tours[board.tourId];
    if (!tour) return;
    set({ anchor: anchor ?? anchorOf(board) });
    // Someone who opens a game of an earlier round is looking back, and is not taken away from it.
    const isCurrent = currentRounds(get()).some(c => c.round.parts.some(p => p.roundId === board.roundId));
    useStore.getState().openBoard(board, tour, how, isCurrent && !FORCED_ROUND_ID && !LINKED_BOARD);
  },
}));

// ---------- who and where ----------

export const isTurkish = (fed: string | undefined): boolean => fed === 'TUR';
const TURKISH = ROSTER.filter(p => isTurkish(p.fed));

/** The players of the country, those on no list but seen at a board included. */
export const turkishPlayers = (extra: Record<string, Player>): Player[] => [...TURKISH, ...Object.values(extra).filter(p => isTurkish(p.fed))];

/** Whose games to follow when a board is opened without saying for whom: a favourite, else a Turkish player, else the stronger one. */
export const anchorOf = (board: Board): string | undefined => {
  const both = [board.white, board.black].filter(p => p.fideId).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  const stars = useFavourites.getState().players;
  return (both.find(p => stars.some(s => s.id === p.fideId)) ?? both.find(p => isTurkish(p.fed)) ?? both[0])?.fideId;
};

export interface CurrentRound {
  section: Section;
  rounds: EventRound[];
  round: EventRound;
}

/** The round of each competition that matters now. */
export const currentRounds = (s: Pick<EventState, 'sections' | 'tours'>, now = Date.now()): CurrentRound[] =>
  currentSections(s.sections, s.tours, now).flatMap(section => {
    const rounds = roundsOf(section, s.tours);
    const round = currentRound(rounds, now);
    return round ? [{ section, rounds, round }] : [];
  });

/** The competition and round the list of games shows. */
export const shownRound = (s: Pick<EventState, 'sections' | 'tours' | 'sectionId' | 'roundN'>, now = Date.now()): CurrentRound | undefined => {
  const section = s.sections.find(x => x.id === s.sectionId) ?? currentRounds(s, now)[0]?.section ?? s.sections[0];
  const rounds = roundsOf(section, s.tours);
  const round = rounds.find(r => r.n === s.roundN) ?? currentRound(rounds, now);
  return section && round ? { section, rounds, round } : undefined;
};

export const boardsOf = (round: EventRound | undefined, boards: Record<string, Board[]>): Board[] => round?.parts.flatMap(p => boards[p.roundId] ?? []) ?? [];

export interface Seat extends CurrentRound {
  board: Board;
  side: 'white' | 'black';
}

/** Where a player sits in the current rounds. A game being played comes before one that is over. */
export const seatOf = (id: string, current: CurrentRound[], boards: Record<string, Board[]>): Seat | undefined => {
  const seats = current.flatMap(c =>
    boardsOf(c.round, boards).flatMap(board => {
      const side = sideOf(board, id);
      return side ? [{ ...c, board, side }] : [];
    }),
  );
  return seats.find(x => stateOf(x.board) === 'live') ?? seats[0];
};

/** Open the selected record without changing the board or video behind the list. */
export const showResults = (player?: Player, sectionId?: string) => {
  const s = useEvent.getState();
  if (sectionId && sectionId !== s.sectionId) s.pickSection(sectionId);
  useEvent.setState({ resultPlayer: player });
  useStore.getState().setView('standings');
};

export const showRound = (section: Section, round: EventRound) => {
  useEvent.setState({ sectionId: section.id, roundN: round.n, resultPlayer: undefined });
  useStore.getState().setView('games');
};

// ---------- what to ask next ----------

const wantedPlayers = (view: string, extra: Record<string, Player>): Player[] => {
  const stars = useFavourites.getState().players;
  return view === 'turkish' || !stars.length ? [...stars, ...turkishPlayers(extra)] : stars;
};

/** How long an answer about a round stays good. */
const roundPace = (r: EventRound, now: number, looking: boolean): number => {
  if (r.finished) return 40 * SECOND; // results still missing; once they are all in, it is not asked again
  if (r.ongoing) return looking ? 5 * SECOND : 9 * SECOND;
  const left = (r.startsAt ?? Infinity) - now;
  return left < 3 * MINUTE ? 12 * SECOND : left < 45 * MINUTE ? 40 * SECOND : left < 6 * HOUR ? 5 * MINUTE : 30 * MINUTE;
};

const tourPace = (t: TournamentInfo, now: number): number => {
  if (t.rounds.some(r => r.ongoing && !r.finished)) return 40 * SECOND;
  const next = t.rounds.find(r => !r.finished);
  if (!next) return HOUR;
  const left = (next.startsAt ?? 0) - now;
  // a round that should have begun, or the next knock-out game, which has no time of its own
  return left < 2 * MINUTE ? 20 * SECOND : left < HOUR ? 2 * MINUTE : 20 * MINUTE;
};

interface Job {
  key: string;
  pace: number;
  /** Among things never read: smaller first. */
  rank: number;
  run: () => Promise<void>;
}

const jobs = (now: number): Job[] => {
  const s = useEvent.getState();
  const { view, roundId: openRoundId } = useStore.getState();
  const out: Job[] = [];
  if (!s.sections.length) return [{ key: `t:${TOUR_ID}`, pace: 4 * SECOND, rank: 0, run: () => readTour(TOUR_ID) }];

  const current = currentRounds(s, now);
  const active = new Set(current.map(c => c.section.id));
  s.sections.forEach((section, i) => {
    for (const part of section.parts) {
      const t = s.tours[part.tourId];
      // Every competition is read once at the start: only then is it known which one is being played.
      const pace = !t ? 5 * SECOND : active.has(section.id) || s.sectionId === section.id ? tourPace(t, now) : 10 * MINUTE;
      out.push({ key: `t:${part.tourId}`, pace, rank: 1 + i / 100, run: () => readTour(part.tourId) });
    }
  });

  const allRead = s.sections.every(section => section.parts.every(p => s.tours[p.tourId]));
  const rounds = new Map<string, Job>();
  const want = (round: EventRound | undefined, rank: number, looking: boolean) => {
    for (const p of round?.parts ?? []) {
      if (settled.has(p.roundId)) continue;
      const pace = p.roundId === openRoundId && isClockUnsure() ? 3 * SECOND : roundPace(round!, now, looking);
      const known = rounds.get(p.roundId);
      if (known && known.pace <= pace) continue;
      rounds.set(p.roundId, { key: `r:${p.roundId}`, pace, rank, run: () => readRound(p.roundId, p.tourId, p.firstBoard) });
    }
  };
  if (allRead) {
    const players = wantedPlayers(view, s.extra);
    const shown = view === 'games' || view === 'standings' ? shownRound(s, now) : undefined;
    if (view === 'standings' && shown) {
      // A standings view combines the selected competition's parts, including games on lower boards.
      // Unpublished future rounds are not polled. Reuse the same serialized queue and completed-round cache.
      for (const r of shown.rounds) {
        if (r.ongoing) want(r, 2, true);
        else if (r.finished) want(r, 9, false);
      }
    }
    // Complete the selected player's history on demand. Existing rounds are shared with the
    // standings and always take lower priority than the live position.
    const profile = s.profile && s.sections.find(section => section.id === s.profile?.sectionId);
    if (profile) {
      for (const r of roundsOf(profile, s.tours)) {
        if (r.ongoing) want(r, 2, true);
        else if (r.finished) want(r, 9, false);
      }
    }
    // The open board may be a linked replay, in a different section from the last list viewed.
    const scoring = view === 'games' ? shown : view === 'live' && openRoundId ? s.sections.flatMap(section => {
      const list = roundsOf(section, s.tours);
      const round = list.find(r => r.parts.some(p => p.roundId === openRoundId));
      return round ? [{ section, rounds: list, round }] : [];
    })[0] : undefined;
    if (scoring) for (const r of scoring.rounds)
      if (r.finished && r.n < scoring.round.n) want(r, 9, false);
    want(shown?.round, 2, true);
    if (view === 'standings' && shown) want(currentRound(shown.rounds, now), 2, true);
    for (const c of current) {
      const someone = players.some(p => p.women === c.section.women || !rosterPlayer(p.id));
      const isOpen = c.rounds.some(r => r.parts.some(p => p.roundId === openRoundId));
      // the first competition is where the page starts, so its boards are always known
      if (someone || isOpen || c === current[0]) want(c.round, 3 + Number(c.section.women) / 10, view === 'turkish' || view === 'favourites');
    }
    const open = current.concat(shown ?? []).flatMap(c => c.rounds).find(r => r.parts.some(p => p.roundId === openRoundId));
    want(open, 3, isClockUnsure());
    // Earlier rounds give the scores of the players in these two views. They are read last, when nothing else waits.
    if (view === 'turkish' || view === 'favourites')
      for (const c of current)
        if (players.some(p => p.women === c.section.women)) for (const r of c.rounds) if (r.finished && r.n < c.round.n) want(r, 9, false);
  }
  return [...out, ...rounds.values()];
};

/** The most overdue thing: what was never read by its rank, the rest by how long its answer has been stale. */
const nextJob = (now: number): Job | undefined => {
  let best: Job | undefined;
  let bestScore = 0;
  for (const job of jobs(now)) {
    const at = askedAt.get(job.key);
    // While a long tournament's history loads, keep refreshing the live boards.
    const score = at === undefined ? (job.rank >= 9 ? 0.5 : 1000 - job.rank) : (now - at) / job.pace >= 1 ? Math.min(900, (now - at) / job.pace) : 0;
    if (score > bestScore) {
      best = job;
      bestScore = score;
    }
  }
  return best;
};

const readTour = async (id: string) => {
  try {
    const data = await getTournament(id);
    const s = useEvent.getState();
    const tours = { ...s.tours, [id]: data };
    // An event with one tournament is a list of one.
    const sections = s.sections.length ? s.sections : sectionsOf(data.group?.tours?.length ? data.group.tours : [{ id, name: data.tour.name }]);
    useEvent.setState({ tours, sections, name: s.name || (data.group?.name ?? data.tour.name), failed: false });
    // the open game's own list of rounds stays up to date as well
    if (useStore.getState().tour?.id === id) useStore.setState({ tour: data.tour, rounds: data.rounds });
  } catch {
    if (!useEvent.getState().sections.length) {
      useEvent.setState({ failed: true });
      useStore.setState({ loadError: true });
    }
  }
};

/** A board on which nothing has happened keeps its object, so what shows it is not drawn again every few seconds. */
const unchanged = (was: Board | undefined, b: Board): boolean =>
  !!was &&
  was.fen === b.fen &&
  was.result === b.result &&
  was.no === b.no &&
  was.white.clock === b.white.clock &&
  was.black.clock === b.black.clock &&
  was.white.fideId === b.white.fideId &&
  was.black.fideId === b.black.fideId &&
  was.white.name === b.white.name &&
  was.black.name === b.black.name &&
  Math.abs((was.movedAt ?? 0) - (b.movedAt ?? 0)) < 3 * SECOND;

const readRound = async (roundId: string, tourId: string, firstBoard: number) => {
  try {
    const data = await getRoundJson(roundId);
    const now = Date.now();
    const s = useEvent.getState();
    const before = new Map(s.boards[roundId]?.map(b => [b.id, b]));
    const boards = boardsFrom(data, tourId, firstBoard, now).map(b => (unchanged(before.get(b.id), b) ? before.get(b.id)! : b));
    const extra = { ...s.extra };
    let more = false;
    for (const p of boards.flatMap(b => [b.white, b.black])) {
      if (!p.fideId || rosterPlayer(p.fideId) || extra[p.fideId]) continue;
      extra[p.fideId] = { id: p.fideId, name: p.name, title: p.title, fed: p.fed, women: !!s.sections.find(x => x.parts.some(y => y.tourId === tourId))?.women };
      more = true;
    }
    if (data.round.finished && boards.length && boards.every(b => b.result !== '*')) settled.add(roundId);
    // The answer also says whether the round has begun or ended, often before the list of rounds is read again.
    const tour = s.tours[tourId];
    const was = tour?.rounds.find(r => r.id === roundId);
    const moved = was && (!!was.ongoing !== !!data.round.ongoing || !!was.finished !== !!data.round.finished);
    const tours = moved
      ? { ...s.tours, [tourId]: { ...tour, rounds: tour.rounds.map(r => (r.id === roundId ? { ...r, ongoing: data.round.ongoing, finished: data.round.finished } : r)) } }
      : s.tours;
    useEvent.setState({ boards: { ...s.boards, [roundId]: boards }, tours, ...(more ? { extra } : {}) });
    const open = useStore.getState();
    if (open.roundId === roundId) {
      const board = boards.find(b => b.id === open.gameId);
      if (board) open.noteBoard(board);
    }
  } catch {
    // asked again when it is due
  }
};

// ---------- which board to turn to ----------

/** The board the page opens with: a linked one, else a favourite's game, else the first board. */
const firstBoard = (): { board: Board; anchor?: string } | undefined => {
  const s = useEvent.getState();
  const link = LINKED_BOARD;
  if (link) {
    const board = s.boards[link.roundId]?.find(b => b.id === link.gameId);
    if (board) return { board };
  }
  if (FORCED_ROUND_ID && s.boards[FORCED_ROUND_ID]?.length) return { board: s.boards[FORCED_ROUND_ID][0] };
  const current = currentRounds(s);
  const seats = useFavourites.getState().players.flatMap(p => {
    const seat = seatOf(p.id, current, s.boards);
    return seat ? [{ board: seat.board, anchor: p.id }] : [];
  });
  const live = seats.find(x => stateOf(x.board) === 'live');
  if (live) return live;
  const all = current.flatMap(c => boardsOf(c.round, s.boards));
  const playing = all.find(b => stateOf(b) === 'live');
  return playing ? { board: playing } : (seats[0] ?? (all[0] && { board: all[0] }));
};

/**
 * Opens the first board as soon as everything it depends on has been read. Before the first pairings there is none;
 * the page then waits for them, and opens one the moment they are published.
 */
const openFirst = () => {
  const s = useEvent.getState();
  if (useStore.getState().gameId) return;
  if (!s.ready) {
    if (!s.sections.length || !s.sections.every(x => x.parts.every(p => askedAt.has(`t:${p.tourId}`)))) return;
    const linked = LINKED_BOARD?.roundId ?? FORCED_ROUND_ID;
    if (linked && !askedAt.has(`r:${linked}`)) {
      void readLinked(linked);
      return;
    }
    if (!linked && jobs(Date.now()).some(j => j.key.startsWith('r:') && j.rank < 9 && !askedAt.has(j.key))) return;
    useEvent.setState({ ready: true });
  }
  const first = firstBoard();
  if (first) useEvent.getState().open(first.board, 'initial', first.anchor);
};

const readLinked = (roundId: string) => {
  askedAt.set(`r:${roundId}`, Date.now());
  const s = useEvent.getState();
  for (const section of s.sections)
    for (const part of section.parts)
      if (s.tours[part.tourId]?.rounds.some(r => r.id === roundId)) return readRound(roundId, part.tourId, part.firstBoard).then(openFirst);
};

/**
 * The next game of the player being followed. It is announced once the open one is over, and opened after a short
 * countdown unless the viewer declines, is looking at earlier moves or is trying out moves of their own. Nothing is
 * announced while paused, so a spoiler-free viewer learns nothing.
 */
const follow = () => {
  const s = useStore.getState();
  const e = useEvent.getState();
  if (!s.gameId || !e.anchor || FORCED_ROUND_ID) return;
  const nothing = () => s.announceBoard(null);
  // Not after "stay here", and not from a game of an earlier round that was opened to look back at.
  if (!s.followLatest || s.paused || !s.resultVisible) return nothing();
  const current = currentRounds(e);
  const seat = seatOf(e.anchor, current, e.boards);
  if (!seat || seat.board.id === s.gameId || stateOf(seat.board) === 'over') return nothing();
  const starts = seat.round.startsAt ?? 0;
  if (stateOf(seat.board) !== 'live' && !seat.round.ongoing && starts - Date.now() > MINUTE) return nothing();
  s.announceBoard(seat.board);
  const up = useStore.getState().nextUp;
  if (!up) return;
  const idle = s.viewPly === null && !s.preview && !s.analysis && !e.profile;
  if (!idle) useStore.setState({ nextUp: { ...up, since: Date.now() } });
  else if (Date.now() - up.since >= AUTO_SWITCH_SEC * SECOND) e.open(seat.board, 'auto', e.anchor);
};

let started = false;
let working = false;

/** Starts following the event. Called once, when the page opens on one. */
export const startEvent = () => {
  if (started) return;
  started = true;
  const step = async () => {
    // Nobody is looking: nothing is asked. The push stream of the open game keeps its connection.
    if (working || document.visibilityState !== 'visible' || quietFor() > 0) return;
    const job = nextJob(Date.now());
    if (!job) return;
    working = true;
    askedAt.set(job.key, Date.now());
    try {
      await job.run();
    } finally {
      working = false;
    }
    openFirst();
    // Until the first board is there, the next thing is asked for as soon as the last one has been answered.
    if (!useEvent.getState().ready && !useEvent.getState().failed) void step();
  };
  void step();
  window.setInterval(() => void step(), 300);
  window.setInterval(follow, SECOND);
  // Once the open game has been read, its clock can run from what the lists already know.
  useStore.subscribe((s, before) => {
    if (s.games === before.games || !s.gameId || !s.roundId || !isClockUnsure()) return;
    const board = useEvent.getState().boards[s.roundId]?.find(b => b.id === s.gameId);
    if (board) s.noteBoard(board);
  });
};
