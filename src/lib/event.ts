// An event played on many boards: what its tournaments are, how their rounds belong together, and what is on each
// board. Everything here is worked out from Lichess' own lists; nothing is asked for and nothing is remembered.
import type { PlayerInfo } from './pgn';
import type { RoundInfo, RoundJson, TournamentInfo } from './lichess';

/** Rapid, then blitz, then the knock-out that decides the blitz titles. */
export type Phase = 'rapid' | 'blitz' | 'final' | 'other';

/** One competition as people know it ("rapid, open"), however many tournaments Lichess has cut it into. */
export interface Section {
  id: string;
  phase: Phase;
  women: boolean;
  /** Lichess' own name, for an event this page has no words for. */
  name: string;
  /** The tournaments it is cut into, with the number of the first board of each. */
  parts: { tourId: string; firstBoard: number }[];
}

const PHASES: Phase[] = ['rapid', 'blitz', 'final', 'other'];

const phaseOf = (name: string): Phase =>
  /stage 2|knock-?out|final/i.test(name) ? 'final' : /rapid/i.test(name) ? 'rapid' : /blitz/i.test(name) ? 'blitz' : 'other';

/** "Boards 31+" and "Open 31+" start at 31, "Boards 1-30" at 1. A name without numbers is a list of its own from 1. */
const boardsOf = (name: string): { first: number; last?: number } => {
  const range = /(\d+)\s*[-–]\s*(\d+)\s*$/.exec(name);
  if (range) return { first: Number(range[1]), last: Number(range[2]) };
  const open = /(\d+)\s*\+\s*$/.exec(name);
  return { first: open ? Number(open[1]) : 1 };
};

/** Sorts the tournaments of an event into its competitions, in the order they are played. */
export const sectionsOf = (tours: { id: string; name: string }[]): Section[] => {
  const sections = new Map<string, Section & { ends: number }>();
  for (const tour of [...tours].sort((a, b) => boardsOf(a.name).first - boardsOf(b.name).first)) {
    const phase = phaseOf(tour.name);
    const women = /\bwomen|\bgirls/i.test(tour.name);
    const id = phase === 'other' ? tour.id : `${phase}-${women ? 'women' : 'open'}`;
    const boards = boardsOf(tour.name);
    const known = sections.get(id);
    if (known) {
      // One year's second part was called "Boards 30+" and still began at 31: it begins after the first part ends.
      known.parts.push({ tourId: tour.id, firstBoard: Math.max(boards.first, known.ends + 1) });
      known.ends = Math.max(known.ends, boards.last ?? 0);
    } else sections.set(id, { id, phase, women, name: tour.name, parts: [{ tourId: tour.id, firstBoard: boards.first }], ends: boards.last ?? 0 });
  }
  return [...sections.values()]
    .sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase) || Number(a.women) - Number(b.women))
    .map(({ ends: _, ...section }) => section);
};

/** A round of a competition: the same round in every tournament it is cut into. */
export interface EventRound {
  /** 1-based, in the order of play. */
  n: number;
  name: string;
  parts: { tourId: string; roundId: string; firstBoard: number }[];
  startsAt?: number;
  ongoing: boolean;
  finished: boolean;
}

/** The rounds of a competition. A tournament that has not been read yet is simply missing from them. */
export const roundsOf = (section: Section | undefined, tours: Record<string, TournamentInfo>): EventRound[] => {
  const byName = new Map<string, { info: RoundInfo; tourId: string; firstBoard: number }[]>();
  for (const part of section?.parts ?? [])
    for (const info of tours[part.tourId]?.rounds ?? []) byName.set(info.name, [...(byName.get(info.name) ?? []), { info, ...part }]);
  return [...byName].map(([name, parts], i) => {
    const starts = parts.map(p => p.info.startsAt).filter(x => x !== undefined);
    return {
      n: i + 1,
      name,
      parts: parts.map(p => ({ tourId: p.tourId, roundId: p.info.id, firstBoard: p.firstBoard })),
      startsAt: starts.length ? Math.min(...starts) : undefined,
      ongoing: parts.some(p => p.info.ongoing && !p.info.finished),
      finished: parts.every(p => p.info.finished),
    };
  });
};

/** Pairings are usually out by then, and the last round has been looked at. */
const SOON_MS = 12 * 60_000;

/**
 * The round to show when nobody has chosen one: the one being played, or the one about to start, or the last one
 * played. Before the first round that is the first one.
 */
export const currentRound = (rounds: EventRound[], now: number): EventRound | undefined => {
  const live = rounds.find(r => r.ongoing);
  if (live) return live;
  const next = rounds.find(r => !r.finished);
  if (next && next.startsAt !== undefined && next.startsAt - now <= SOON_MS) return next;
  const played = rounds.filter(r => r.finished);
  return played[played.length - 1] ?? next ?? rounds[0];
};

const NEXT_PHASE_MS = 3 * 3_600_000;

/**
 * The competitions that matter now: those being played, else those about to start, else the last ones played. Open and
 * women go together, so a day's favourites are found wherever they play.
 */
export const currentSections = (sections: Section[], tours: Record<string, TournamentInfo>, now: number): Section[] => {
  const read = sections.map(section => ({ section, phase: section.phase, rounds: roundsOf(section, tours) })).filter(x => x.rounds.length);
  const live = new Set(read.filter(x => x.rounds.some(r => r.ongoing)).map(x => x.phase));
  if (!live.size) {
    const due = (r: EventRound) => r.finished || (r.startsAt !== undefined && r.startsAt - now <= NEXT_PHASE_MS);
    // The last stage that has begun or is about to; before the event, the first one.
    const phase = PHASES.filter(p => read.some(x => x.phase === p && x.rounds.some(due))).pop() ?? read[0]?.phase;
    if (phase) live.add(phase);
  }
  return read.filter(x => live.has(x.phase)).map(x => x.section);
};

export interface BoardSide extends PlayerInfo {
  fed?: string;
  /** Seconds left after this player's last move. */
  clock?: number;
}

/** One board of a round as it stood when it was last read. */
export interface Board {
  /** The game's id on Lichess. */
  id: string;
  roundId: string;
  tourId: string;
  /** Number of the table in the hall. */
  no: number;
  white: BoardSide;
  black: BoardSide;
  fen: string;
  lastMove?: string;
  /** '*', '1-0', '0-1' or '1/2-1/2'. */
  result: string;
  /** Half-moves played. */
  plies: number;
  /** When the last move was played (ms since epoch), when Lichess says how long the player to move has been thinking. */
  movedAt?: number;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Half-moves played in a position, from the numbers at its end. */
export const pliesOf = (fen: string): number => {
  const f = fen.split(' ');
  return Math.max(0, (Number(f[5]) || 1) - 1) * 2 + (f[1] === 'b' ? 1 : 0);
};

/** Reads the boards of a round out of Lichess' answer. `now` is when the answer came. */
export const boardsFrom = (data: RoundJson, tourId: string, firstBoard: number, now: number): Board[] =>
  data.games.flatMap((g, i) => {
    const [w, b] = g.players ?? [];
    if (!w || !b) return [];
    const side = (p: NonNullable<typeof w>): BoardSide => ({
      name: p.name,
      title: p.title,
      rating: p.rating,
      fideId: p.fideId ? String(p.fideId) : undefined,
      fed: p.fed,
      clock: p.clock === undefined ? undefined : p.clock / 100,
    });
    const fen = g.fen ?? START_FEN;
    const result = g.status === '½-½' || g.status === '1/2-1/2' ? '1/2-1/2' : g.status === '1-0' || g.status === '0-1' ? g.status : '*';
    return [
      {
        id: g.id,
        roundId: data.round.id,
        tourId,
        no: firstBoard + i,
        white: side(w),
        black: side(b),
        fen,
        lastMove: g.lastMove,
        result,
        plies: pliesOf(fen),
        movedAt: result === '*' && g.lastMove && g.thinkTime !== undefined ? now - g.thinkTime * 1000 : undefined,
      },
    ];
  });

export type BoardState = 'ahead' | 'live' | 'over';
export const stateOf = (b: Board): BoardState => (b.result !== '*' ? 'over' : b.plies > 0 || b.lastMove ? 'live' : 'ahead');

export const sideOf = (b: Board, playerId: string | undefined): 'white' | 'black' | undefined =>
  playerId === undefined ? undefined : b.white.fideId === playerId ? 'white' : b.black.fideId === playerId ? 'black' : undefined;

/** Seconds left for one side at `now`. The clock of the side to move runs. */
export const clockOf = (b: Board, side: 'white' | 'black', now: number): number | undefined => {
  const left = b[side].clock;
  if (left === undefined || b.movedAt === undefined || (b.fen.split(' ')[1] === 'w') !== (side === 'white')) return left;
  return Math.max(0, left - Math.max(0, now - b.movedAt) / 1000);
};

/** What a game gave one of its players, once it is over. */
export const pointsOf = (b: Board, side: 'white' | 'black'): 0 | 0.5 | 1 | undefined =>
  b.result === '1/2-1/2' ? 0.5 : b.result === '1-0' ? (side === 'white' ? 1 : 0) : b.result === '0-1' ? (side === 'white' ? 0 : 1) : undefined;

/**
 * A player's score before a round, from the boards of every round before it. Undefined unless all of them have been
 * read and the player sat at a board in each: a bye or a missed round is not something the boards can tell.
 */
export const scoreBefore = (playerId: string, rounds: EventRound[], n: number, boards: Record<string, Board[]>): number | undefined => {
  let points = 0;
  for (const round of rounds) {
    if (round.n >= n) break;
    if (!round.finished || round.parts.some(p => !boards[p.roundId])) return undefined;
    const board = round.parts.flatMap(p => boards[p.roundId]).find(b => sideOf(b, playerId));
    const got = board && pointsOf(board, sideOf(board, playerId)!);
    if (got === undefined) return undefined;
    points += got;
  }
  return points;
};
