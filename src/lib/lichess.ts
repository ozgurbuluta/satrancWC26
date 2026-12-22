import { LICHESS } from '../config';

export interface RoundInfo {
  id: string;
  name: string;
  slug: string;
  startsAt?: number;
  ongoing?: boolean;
  finished?: boolean;
  url: string;
}

export interface TournamentInfo {
  tour: {
    id: string;
    name: string;
    slug: string;
    info?: { tc?: string; location?: string; players?: string; format?: string };
    /** First and last day of play. */
    dates?: number[];
    url: string;
  };
  rounds: RoundInfo[];
  /** An event played in several tournaments at once: open and women, boards 1 to 30 and the rest. */
  group?: { id: string; name: string; tours: { id: string; name: string }[] };
  defaultRoundId?: string;
}

export interface RoundJsonGame {
  id: string;
  name: string;
  fen?: string;
  lastMove?: string;
  /** Seconds the side to move has spent on this move. */
  thinkTime?: number;
  status?: string;
  /** White, then Black. Clocks are in hundredths of a second. */
  players?: { name: string; title?: string; rating?: number; fideId?: number; fed?: string; clock?: number }[];
}

export interface RoundJson {
  round: RoundInfo;
  games: RoundJsonGame[];
  photos?: Record<string, { small?: string; medium?: string }>;
}

/** Lichess answers 429 when it is asked too much, and wants a full minute of silence after it. */
const COOL_OFF_MS = 60_000;
/** The same status with another message: too many requests open at once. That is over as soon as one of them ends. */
const CROWDED_MS = 4_000;
/** A request that hangs would hold up everything behind it. */
const TIMEOUT_MS = 25_000;

let quietUntil = 0;
/** How long nothing may be asked, in ms. */
export const quietFor = (): number => Math.max(0, quietUntil - Date.now());

/** Notes a refusal, so that nothing on the page asks again too soon. A longer wait named by the server is kept in full. */
const refused = async (res: Response) => {
  const text = await res.text().catch(() => '');
  const named = Number(res.headers.get('Retry-After')) * 1000 || 0;
  quietUntil = Math.max(quietUntil, Date.now() + Math.max(named, /at a time/i.test(text) ? CROWDED_MS : COOL_OFF_MS));
};

interface Job {
  run: () => Promise<void>;
}
const waiting: Job[] = [];
let busy = false;

const next = () => {
  if (busy) return;
  const job = waiting.shift();
  if (!job) return;
  busy = true;
  void job.run().finally(() => {
    busy = false;
    next();
  });
};

/**
 * Lichess asks to be asked one thing at a time. Everything the page reads from it, other than the push stream, waits
 * its turn here. `urgent` goes to the front: something the viewer has just asked for. During a cool-off a request is
 * turned down on the spot; whoever wanted it asks again on its own schedule.
 */
const ask = <T>(url: string, read: (res: Response) => Promise<T>, urgent = false, headers?: Record<string, string>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const run = async () => {
      if (quietFor() > 0) {
        reject(new Error(`waiting before ${url}`));
        return;
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: ctrl.signal, headers });
        if (res.status === 429) await refused(res);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        resolve(await read(res));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      } finally {
        clearTimeout(timer);
      }
    };
    if (urgent) waiting.unshift({ run });
    else waiting.push({ run });
    next();
  });

const json = <T>(url: string, urgent = false): Promise<T> => ask(url, res => res.json() as Promise<T>, urgent, { Accept: 'application/json' });
const text = (url: string, urgent = false): Promise<string> => ask(url, res => res.text(), urgent);

export const getTournament = (tourId: string) => json<TournamentInfo>(`${LICHESS}/api/broadcast/${tourId}`);

export const getRoundJson = (roundId: string, urgent = false) => json<RoundJson>(`${LICHESS}/api/broadcast/-/-/${roundId}`, urgent);

export const getRoundPgn = (roundId: string) => text(`${LICHESS}/api/broadcast/round/${roundId}.pgn`);

/** One game of a round. A few KB, where the round's own file runs to half a megabyte on a day with a hundred boards. */
export const getGamePgn = (roundId: string, gameId: string, urgent = false) => text(`${LICHESS}/api/study/${roundId}/${gameId}.pgn`, urgent);

export const getTournamentPgn = (tourId: string) => text(`${LICHESS}/api/broadcast/${tourId}.pgn`);

export type FeedStatus = 'connecting' | 'live' | 'polling';

/** How an update reached the page: handed over by the push stream, or found by the slow poll. */
export type FeedVia = 'stream' | 'poll';

/**
 * Follows a round with the lowest delay available.
 *
 * Primary path: Lichess' push stream, which sends a game's full PGN the moment
 * a move is added. Safety net: a slow poll (of the round's PGN, or of what
 * `read` returns) that catches anything a stalled connection missed, and
 * speeds up while the stream is down.
 */
export const followRound = (
  roundId: string,
  onPgn: (pgn: string, via: FeedVia) => void,
  onStatus: (s: FeedStatus) => void,
  read: () => Promise<string> = () => getRoundPgn(roundId),
): (() => void) => {
  let stopped = false;
  let ctrl: AbortController | undefined;
  let streamHealthy = false;
  let retry = 0;
  let pollTimer: number | undefined;

  const deliver = (pgn: string, via: FeedVia) => {
    if (!stopped && pgn.trim()) onPgn(pgn, via);
  };

  const runStream = async () => {
    while (!stopped) {
      ctrl = new AbortController();
      let turnedAway = false;
      try {
        const res = await fetch(`${LICHESS}/api/stream/broadcast/round/${roundId}.pgn`, { signal: ctrl.signal });
        if (res.status === 429) {
          turnedAway = true;
          await refused(res);
        }
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!streamHealthy) {
            streamHealthy = true;
            retry = 0;
            onStatus('live');
          }
          buf += decoder.decode(value, { stream: true });
          // Each game ends with a blank-line gap; keep an incomplete tail buffered.
          const cut = buf.lastIndexOf('\n\n\n');
          if (cut === -1) continue;
          deliver(buf.slice(0, cut), 'stream');
          buf = buf.slice(cut + 3);
        }
      } catch {
        // fall through to reconnect
      }
      if (stopped) return;
      streamHealthy = false;
      retry++;
      onStatus('polling');
      // A dropped line is picked up again at once. A refusal is not: each new attempt costs the polls their turn too.
      const wait = turnedAway ? Math.min(COOL_OFF_MS, 5000 * retry) : Math.min(8000, 800 * retry);
      await new Promise(r => setTimeout(r, Math.max(quietFor(), wait)));
    }
  };

  const poll = async () => {
    window.clearTimeout(pollTimer);
    if (stopped) return;
    try {
      deliver(await read(), 'poll');
    } catch {
      // ignore; the next tick retries
    }
    if (!stopped) pollTimer = window.setTimeout(poll, streamHealthy ? 20000 : 2500);
  };

  // Phones suspend network streams in the background; refresh right away on return.
  const onVisible = () => {
    if (document.visibilityState === 'visible') void poll();
  };
  document.addEventListener('visibilitychange', onVisible);

  onStatus('connecting');
  void poll(); // paints the page immediately even if the stream is slow to open
  void runStream();

  return () => {
    stopped = true;
    ctrl?.abort();
    window.clearTimeout(pollTimer);
    document.removeEventListener('visibilitychange', onVisible);
  };
};
