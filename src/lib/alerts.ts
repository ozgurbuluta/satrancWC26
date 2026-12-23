// When a followed player's game is worth a word while another game is being watched, and which word.
//
// Every game has a state: level, winning for White, winning for Black, or its result. What the viewer was last told
// about a game is kept beside what is true now, and only the difference between the two is ever news. So a game that
// swings and swings back while something else was being said is not mentioned at all.
import type { Score } from './engine';

export type Standing = 'even' | 'white' | 'black';
export type GameState = Standing | '1-0' | '0-1' | '1/2-1/2';

/** From here a side is winning (centipawns), the same line the words above the board use. */
const ENTER = 250;
/** A winning side stays so until its lead is down to this, so a score around the line does not flicker. */
const LEAVE = 120;

export const standingOf = (score: Score, was: GameState = 'even'): Standing => {
  const cp = score.mate !== undefined ? Math.sign(score.mate) * 10_000 : (score.cp ?? 0);
  if (was === 'white' && cp >= LEAVE) return 'white';
  if (was === 'black' && cp <= -LEAVE) return 'black';
  return cp >= ENTER ? 'white' : cp <= -ENTER ? 'black' : 'even';
};

export interface Watched {
  /** What the viewer knows: the state of the first look, or of the last thing that was said. */
  told: GameState;
  now: GameState;
  /** When `now` became true. */
  since: number;
  /** A change seen once. It counts when the next look says the same. */
  pending?: Standing;
}

const isResult = (s: GameState): boolean => s === '1-0' || s === '0-1' || s === '1/2-1/2';

/** One more look at a game. The first one is only remembered: how a game stood before the visit is not news. */
export const observe = (w: Watched | undefined, seen: GameState, at: number): Watched => {
  if (!w) return { told: seen, now: seen, since: at };
  if (seen === w.now) return w.pending ? { ...w, pending: undefined } : w;
  if (isResult(seen) || w.pending === seen) return { told: w.told, now: seen, since: at };
  return { ...w, pending: seen as Standing };
};

/** What happened, from the side of the player who is followed. */
export type AlertKind = 'winning' | 'losing' | 'turned' | 'collapsed' | 'back' | 'slipped' | 'won' | 'lost' | 'held' | 'missed';

export const kindFor = (told: GameState, now: GameState, side: 'white' | 'black'): AlertKind | undefined => {
  if (told === now || isResult(told)) return undefined;
  const mine = side;
  const theirs = side === 'white' ? 'black' : 'white';
  const good = now === mine || now === (side === 'white' ? '1-0' : '0-1');
  const bad = now === theirs || now === (side === 'white' ? '0-1' : '1-0');
  if (isResult(now)) {
    // A win that was already said to be coming is not said twice; a draw is news only where it was not expected.
    if (good) return told === mine ? undefined : 'won';
    if (bad) return told === theirs ? undefined : 'lost';
    return told === theirs ? 'held' : told === mine ? 'missed' : undefined;
  }
  if (good) return told === theirs ? 'turned' : 'winning';
  if (bad) return told === mine ? 'collapsed' : 'losing';
  return told === mine ? 'slipped' : 'back';
};

const WEIGHT: Record<AlertKind, number> = { turned: 3, collapsed: 3, won: 3, lost: 3, winning: 2, losing: 2, held: 2, missed: 2, back: 1, slipped: 1 };

/** Never more than one in this time, however much happens in the last seconds of a round. */
export const ALERT_EVERY_MS = 30_000;
/** What could not be said within this time is old news. */
export const STALE_MS = 180_000;

export interface Candidate {
  id: string;
  side: 'white' | 'black';
  watched: Watched;
}

/** The one thing most worth saying now, if anything may be said at all. */
export const pickAlert = <T extends Candidate>(games: T[], now: number, lastAt: number | undefined): (T & { kind: AlertKind }) | undefined => {
  if (lastAt !== undefined && now - lastAt < ALERT_EVERY_MS) return undefined;
  return games
    .flatMap(g => {
      const kind = now - g.watched.since > STALE_MS ? undefined : kindFor(g.watched.told, g.watched.now, g.side);
      return kind ? [{ ...g, kind }] : [];
    })
    .sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || b.watched.since - a.watched.since)[0];
};
