import { create } from 'zustand';
import { CHAMPION_FIDE_ID, EVENT_TOUR_ID, FORCED_ROUND_ID, GAMES_IN_MATCH, IS_MATCH, LINKED_BOARD, LINKED_GAME_NO, LINKED_PLY, STREAM_PRESETS, TOUR_ID } from './config';
import type { Lang } from './i18n';
import { track, trackView } from './lib/analytics';
import { engineLineCount } from './lib/engine-settings';
import { pliesOf, type Board } from './lib/event';
import { resultPoints, type Notation } from './lib/format';
import {
  followRound,
  getGamePgn,
  getRoundJson,
  getTournament,
  getTournamentPgn,
  type FeedStatus,
  type FeedVia,
  type RoundInfo,
  type TournamentInfo,
} from './lib/lichess';
import { parseGame, splitGames, type GameData, type PlayerInfo } from './lib/pgn';
import { moveByUci, type PlayedMove } from './lib/position';
import { playMove } from './lib/sound';
import { readJson, writeJson } from './lib/storage';
import { fetchStreamFeeds, type StreamFeeds } from './lib/streams';

/** What opened a game: the page itself, a hand, the next round, the row of followed games, or a note about a favourite. */
export type OpenedBy = 'initial' | 'manual' | 'auto' | 'quick' | 'alert';

export interface Settings {
  lang: Lang;
  notation: Notation;
  /** Seconds the board is held back to match a video stream. */
  delaySec: number;
  sound: boolean;
  engine: boolean;
  engineLines: number;
  arrow: boolean;
  streamId: string;
  streamHidden: boolean;
  /** Width of the side column in px on desktop (0 = automatic). */
  sideWidth: number;
  /** Height of the video in px on desktop (0 = automatic: as large as its width allows, less when the moves need the room). */
  videoHeight: number;
  /** The column left of the board (win chance, guessing, move times) is closed; its parts are in the tabs instead. */
  leftHidden: boolean;
  /** Open every game paused at the last move you saw, so nothing is spoiled. */
  spoilerShield: boolean;
  /** Guess the next move before it is shown; engine suggestions wait until you have guessed. */
  guessMode: boolean;
  /** The games of a round as lines instead of small boards. Not chosen: lines on a phone, boards elsewhere. */
  gamesAsList: boolean | null;
  /** A short word when something happens in a favourite's game that is not on the board. */
  alerts: boolean;
}

const DEFAULTS: Settings = {
  lang: 'tr',
  notation: 'tr',
  delaySec: 0,
  sound: true,
  engine: true,
  engineLines: 3,
  arrow: true,
  streamId: 'yt-chesscomtr',
  streamHidden: false,
  sideWidth: 0,
  videoHeight: 0,
  leftHidden: false,
  spoilerShield: false,
  guessMode: false,
  gamesAsList: null,
  alerts: true,
};

const SETTINGS_KEY = 'wcc26:settings';
const savedSettings = readJson<Partial<Settings>>(SETTINGS_KEY, {});
const PAUSE_KEY = 'wcc26:pause';
const SEEN_KEY = 'wcc26:seen';
const GUESS_KEY = 'satranc:guesses';

/** Paused ply per game id, so a pause survives closing the tab. */
const pauses = readJson<Record<string, number>>(PAUSE_KEY, {});
/** Furthest ply this browser has shown per game id. */
const seen = readJson<Record<string, number>>(SEEN_KEY, {});

export interface MatchGame {
  roundNo: number;
  white: PlayerInfo;
  black: PlayerInfo;
  result: string;
  /** UCI moves, for comparing openings between games of the match. */
  moves: string[];
  sans: string[];
  opening?: string;
}

/** The viewer's prediction for the move that has not been shown yet. */
export interface Guess {
  gameId: string;
  /** 1-based half-move the guess is for. */
  forPly: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  /** Position if the guess were played, for the engine's opinion of it. */
  fenAfter: string;
}

/** A prediction once the real move is known. */
export interface GuessEntry {
  ply: number;
  guess: string;
  played: string;
  hit: boolean;
  /** Position before the move, and after the guessed move. */
  fenBefore: string;
  fenAfterGuess: string;
}

/**
 * The viewer's own line on the main board. It carries its own starting
 * position, so nothing that happens to the game afterwards (new moves, a
 * correction in the feed, a longer delay) can change what it shows.
 */
export interface Analysis {
  gameId: string;
  /** Half-moves of the game that had been played in the starting position. */
  rootPly: number;
  rootFen: string;
  rootLastMove?: [string, string];
  rootCheck: boolean;
  /** Moves of the game that were visible when the line was started, to say later that play has gone on. */
  revealedAtStart: number;
  /** The viewer's own moves from the starting position. */
  moves: PlayedMove[];
  /** How many of them are on the board. */
  cursor: number;
}

/** What the board shows for a line: its starting position, or the position after the last own move on the board. */
export const analysisPosition = (a: Analysis): { fen: string; lastMove?: [string, string]; check: boolean } => {
  const m = a.cursor > 0 ? a.moves[a.cursor - 1] : undefined;
  return m ? { fen: m.fen, lastMove: [m.from, m.to], check: m.check } : { fen: a.rootFen, lastMove: a.rootLastMove, check: a.rootCheck };
};

/** A position from another game shown on the board for comparison. */
export interface Preview {
  fen: string;
  lastMove?: [string, string];
  label: string;
}

/** The views of the page. The broadcast is beside all of them. */
export type View = 'live' | 'games' | 'turkish' | 'favourites' | 'standings' | 'schedule';

interface State {
  tour?: TournamentInfo['tour'];
  rounds: RoundInfo[];
  roundId?: string;
  games: Record<string, GameData>;
  gameOrder: string[];
  gameId?: string;
  feed: FeedStatus;
  loadError: boolean;
  feds: Record<string, string>;
  matchGames: MatchGame[];
  /** Recent live streams of each preset channel, used to find a game's video. */
  streamFeeds: StreamFeeds;
  /** Number of plies of the selected game that are visible (after sync delay and pause). */
  revealed: number;
  resultVisible: boolean;
  /** null = follow the newest visible move. */
  viewPly: number | null;
  flipped: boolean;
  /** Catch-up mode: nothing past `pausePly` is shown until the viewer asks. */
  paused: boolean;
  pausePly: number;
  /** Auto-reveal interval in ms while paused (0 = off). */
  autoplayMs: number;
  preview: Preview | null;
  /** The viewer's own line on the board, or null while the board shows the game. */
  analysis: Analysis | null;
  /** Prediction waiting for the next move. */
  guess: Guess | null;
  /** Past predictions per game id. */
  guessLog: Record<string, GuessEntry[]>;
  /** Half-move for which the viewer looked at the engine instead of guessing. */
  peekedPly: number | null;
  /** The viewer chose to see the video even though the board is paused. */
  streamUncovered: boolean;
  /** What the page shows beside the broadcast. The open game keeps running underneath in every view. */
  view: View;
  /** Follow the match: open the next game by itself when it starts. */
  followLatest: boolean;
  /**
   * A newer game is live or about to start. `since` restarts the short countdown before it opens. In an event it is
   * the next board of the player being followed.
   */
  nextUp: { roundId: string; since: number; board?: Board } | null;
  settings: Settings;
  init: () => void;
  selectRound: (id: string) => void;
  selectGame: (id: string) => void;
  setViewPly: (n: number | null) => void;
  step: (delta: number) => void;
  toggleFlip: () => void;
  pause: () => void;
  resume: () => void;
  revealNext: () => void;
  restart: () => void;
  setAutoplay: (ms: number) => void;
  setPreview: (p: Preview | null) => void;
  /**
   * Plays a move of the viewer's own on the board, from whatever position it
   * shows. Starts a line if there is none. False when the move is not legal
   * there or the board cannot be played on (another game's position is shown).
   */
  analysisMove: (uci: string) => boolean;
  /** Shows the line after its first `n` own moves. */
  analysisGoto: (n: number) => void;
  /** Drops the line and shows the game position it started from. */
  closeAnalysis: () => void;
  /** Records the viewer's prediction for the next move of the game. Only the Tahmin tab calls this. */
  makeGuess: (move: { uci: string }) => void;
  clearGuess: () => void;
  /** Show the engine for the current move; that move can then no longer be guessed. */
  peekEngine: () => void;
  setStreamUncovered: (v: boolean) => void;
  setView: (v: View) => void;
  /** Opens one board of an event: its own game first, then the feed of its round. `follow`: move on to the player's next game afterwards. */
  openBoard: (board: Board, tour: TournamentInfo, how: OpenedBy, follow: boolean) => void;
  /** Takes in how the event's lists last saw the open game: the clock of the move being thought about, and moves that were missed. */
  noteBoard: (board: Board) => void;
  /** Announces the next board of the player being followed, or takes the announcement back. */
  announceBoard: (board: Board | null) => void;
  /** Open the game announced in `nextUp` (or any round) and keep following the match. */
  goToRound: (id: string) => void;
  /** Dismiss the announcement and stay on this game. */
  stayHere: () => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

let stopFeed: (() => void) | undefined;
let revealTimer: number | undefined;
let autoplayTimer: number | undefined;
let started = false;
const rawById = new Map<string, string>();
/** When the feed last changed a game (ms since epoch), 0 where that says nothing about when the move was played. */
const rawAt = new Map<string, number>();
/** Whether it is still unknown when the last move of the open game was played, so its clock cannot run yet. */
let clockUnsure = false;
export const isClockUnsure = (): boolean => clockUnsure;
/** When the open game was last asked for on its own. */
let gameAskedAt = 0;

/** Moves that have arrived and passed the sync delay, ignoring any pause. */
const delayedCount = (g: GameData, delaySec: number): number => {
  const tNow = Date.now() - delaySec * 1000;
  let n = 0;
  while (n < g.plies.length && g.plies[n].seenAt <= tNow) n++;
  return n;
};

/** Seconds a "next game" announcement is shown before the page moves there by itself. */
export const AUTO_SWITCH_SEC = 10;
const SOON_MS = 30 * 60 * 1000;

/** The game that is being played now, or starts within half an hour. */
const liveRoundOf = (rounds: RoundInfo[]): RoundInfo | undefined => {
  const now = Date.now();
  return (
    rounds.find(r => r.ongoing && !r.finished) ??
    rounds.find(r => !r.finished && r.startsAt !== undefined && r.startsAt - now <= SOON_MS && now - r.startsAt < 12 * 3600 * 1000)
  );
};

/** Board to open in a round with several games (tie-breaks are played one after another). */
const pickGame = (order: string[], games: Record<string, GameData>): string | undefined => {
  const started = order.filter(id => games[id].plies.length > 0);
  return [...started].reverse().find(id => games[id].result === '*') ?? started[started.length - 1] ?? order[0];
};

/** A game the viewer chose not to be taken to; it is not announced again. */
let declinedRoundId: string | undefined;
/** The viewer picked a board in this round themselves, so boards are no longer followed for them. */
let boardChosenByHand = false;

/**
 * When the page last came back to the front (ms since epoch, 0 if it never left).
 * A browser holds back the network and the timers of a tab in the background, so
 * for a while after the return a move may arrive that was played long before.
 */
let backAt = 0;
const BACK_GRACE_MS = 20_000;
let linkedPlyPending = (LINKED_GAME_NO !== undefined || LINKED_BOARD !== undefined) && LINKED_PLY !== undefined;
let pauseReveals = 0;
let feedFallbackSent = false;
let delayTrackTimer: number | undefined;
const browsedGames = new Set<string>();

export const useStore = create<State>((set, get) => {
  const persistPause = () => {
    const s = get();
    if (!s.gameId) return;
    if (s.paused) pauses[s.gameId] = s.pausePly;
    else delete pauses[s.gameId];
    writeJson(PAUSE_KEY, pauses);
  };

  /** Pause state a game should open with: a stored pause, or the spoiler shield. */
  const pauseFor = (gameId: string): Pick<State, 'paused' | 'pausePly' | 'autoplayMs'> => {
    const stored = pauses[gameId];
    if (stored !== undefined) return { paused: true, pausePly: stored, autoplayMs: 0 };
    if (get().settings.spoilerShield) return { paused: true, pausePly: seen[gameId] ?? 0, autoplayMs: 0 };
    return { paused: false, pausePly: 0, autoplayMs: 0 };
  };

  const stopAutoplay = () => {
    window.clearInterval(autoplayTimer);
    autoplayTimer = undefined;
  };

  const recomputeReveal = () => {
    window.clearTimeout(revealTimer);
    const s = get();
    const g = s.gameId ? s.games[s.gameId] : undefined;
    if (!g) {
      if (s.revealed !== 0 || s.resultVisible) set({ revealed: 0, resultVisible: false });
      return;
    }
    const tNow = Date.now() - s.settings.delaySec * 1000;
    const available = delayedCount(g, s.settings.delaySec);
    const over = g.result !== '*';
    // Nothing left to hide once a finished game has been stepped through to the end.
    if (s.paused && over && s.pausePly >= g.plies.length) {
      stopAutoplay();
      set({ paused: false, autoplayMs: 0 });
      persistPause();
    }
    const paused = get().paused;
    const n = paused ? Math.min(available, s.pausePly) : available;
    const resultVisible = over && n === g.plies.length && g.resultSeenAt <= tNow;

    if (n !== s.revealed || resultVisible !== s.resultVisible) {
      if (n === s.revealed + 1 && s.viewPly === null && s.settings.sound) playMove(g.plies[n - 1].capture);
      const patch: Partial<State> = {
        revealed: n,
        resultVisible,
        viewPly: s.viewPly !== null && s.viewPly >= n ? null : s.viewPly,
      };
      if (n !== s.revealed) {
        // A prediction is settled by the first move shown after it, and only by that one.
        const guess = s.guess;
        if (guess && guess.gameId === g.id && n > s.revealed && guess.forPly === s.revealed + 1) {
          const played = g.plies[s.revealed];
          const entry: GuessEntry = {
            ply: guess.forPly,
            guess: guess.san,
            played: played.san,
            hit: played.uci === guess.uci,
            fenBefore: s.revealed === 0 ? g.initialFen : g.plies[s.revealed - 1].fen,
            fenAfterGuess: guess.fenAfter,
          };
          const guessLog = { ...s.guessLog, [g.id]: [...(s.guessLog[g.id] ?? []).filter(e => e.ply !== entry.ply), entry] };
          writeJson(GUESS_KEY, guessLog);
          patch.guessLog = guessLog;
          track('guess_result', { hit: entry.hit, quality: 'unknown' });
        }
        patch.guess = null;
        patch.peekedPly = null;
      }
      if (resultVisible) patch.guess = null; // the game ended (a draw was agreed, someone resigned): nothing left to predict
      set(patch);
    }
    if (n > (seen[g.id] ?? 0)) {
      seen[g.id] = n;
      writeJson(SEEN_KEY, seen);
    }

    const nextAt =
      available < g.plies.length ? g.plies[available].seenAt : over && g.resultSeenAt > tNow ? g.resultSeenAt : undefined;
    if (nextAt !== undefined) revealTimer = window.setTimeout(recomputeReveal, Math.max(30, nextAt - tNow));
  };

  /** Uses Lichess' "think time" to learn when the latest move was actually played. */
  const syncThinkTime = async (roundId: string, again = false) => {
    const before = get();
    const lenBefore = before.gameId ? before.games[before.gameId]?.plies.length : undefined;
    try {
      const data = await getRoundJson(roundId);
      const s = get();
      if (s.roundId !== roundId) return;
      const feds: Record<string, string> = { ...s.feds };
      for (const g of data.games) for (const p of g.players ?? []) if (p.fideId && p.fed) feds[String(p.fideId)] = p.fed;
      const patch: Partial<State> = { feds };

      const g = s.gameId ? s.games[s.gameId] : undefined;
      const remote = data.games.find(x => x.id === s.gameId);
      if (g && remote && remote.thinkTime !== undefined && g.plies.length > 0 && g.plies.length === lenBefore && g.result === '*') {
        const plies = g.plies.slice();
        const last = plies[plies.length - 1];
        // The answer must be about the move this page has as the last one: a think time for another move would be wrong for it.
        if (!remote.fen || remote.fen.split(' ')[0] === last.fen.split(' ')[0]) {
          plies[plies.length - 1] = { ...last, seenAt: Date.now() - remote.thinkTime * 1000 };
          patch.games = { ...s.games, [g.id]: { ...g, plies } };
        } else if (!again) {
          window.setTimeout(() => void syncThinkTime(roundId, true), 4000);
        }
      }
      set(patch);
      recomputeReveal();
    } catch {
      // flags and the exact clock start are nice-to-have
    }
  };

  const ingest = (roundId: string, pgn: string, via: FeedVia = 'stream') => {
    const s = get();
    if (s.roundId !== roundId) return;
    const now = Date.now();
    // When a move is seen is taken as when it was played. That holds for a move the push stream hands to a page in
    // front. It does not hold for one the slow poll found, or one that reached a tab in the background or just back
    // from it: such a move may have been played long before, and its clock would run from the wrong moment.
    const late = via === 'poll' || document.visibilityState !== 'visible' || now - backAt < BACK_GRACE_MS;
    const games = { ...s.games };
    const order = s.gameOrder.slice();
    let changed = false;
    let needThinkSync = false;
    for (const chunk of splitGames(pgn)) {
      const id = /\[GameURL "[^"]*\/([^"/]+)"\]/.exec(chunk)?.[1];
      if (id && rawById.get(id) === chunk) continue;
      if (id && !IS_MATCH) {
        // A round of an event has up to a hundred boards. Only the open one is worked through as its moves come in;
        // the others are kept as they came, so that turning to one of them shows it at once.
        rawAt.set(id, rawById.has(id) && !late ? now : 0);
        if (id !== s.gameId) {
          rawById.set(id, chunk);
          continue;
        }
      }
      const prev = id ? games[id] : undefined;
      const parsed = parseGame(chunk, prev, prev ? now : 0);
      if (!parsed) continue;
      // A slow answer can be older than the move the stream has just brought. A real correction comes again.
      const newest = prev?.plies[prev.plies.length - 1]?.seenAt ?? 0;
      if (prev && via === 'poll' && parsed.plies.length < prev.plies.length && now - newest < 10_000) continue;
      rawById.set(parsed.id, chunk);
      // More than one new move at once means we were away, and so does a move that arrived late: when it was
      // played is not known here, so Lichess is asked.
      const added = prev ? parsed.plies.length - prev.plies.length : 0;
      if (added >= 2 || (added === 1 && late)) needThinkSync = true;
      if (!games[parsed.id]) order.push(parsed.id);
      games[parsed.id] = parsed;
      changed = true;
    }
    if (!changed && !s.loadError) return;
    const patch: Partial<State> = { games, gameOrder: order, loadError: false };
    if (!s.gameId && order[0]) {
      // First data for this round: decide the pause state before anything is shown.
      const first = pickGame(order, games) ?? order[0];
      patch.gameId = first;
      Object.assign(patch, pauseFor(first));
    }
    set(patch);
    recomputeReveal();
    if (!s.gameId) showLinkedPly();
    if (!IS_MATCH) {
      // The lists of the event know when the move was played; the next look at them settles it (`noteBoard`).
      if (needThinkSync || (s.gameId && !s.games[s.gameId])) clockUnsure = true;
      return;
    }
    if (needThinkSync) void syncThinkTime(roundId);
    followNextBoard();
  };

  /** Tie-break days: once a game is over and the next one has started, move on to it. */
  const followNextBoard = () => {
    const s = get();
    // Never while the viewer is browsing or playing their own line: the board is theirs until they return.
    if (boardChosenByHand || !s.followLatest || s.paused || s.viewPly !== null || s.preview || s.analysis || s.gameOrder.length < 2 || !s.gameId) return;
    const cur = s.games[s.gameId];
    if (!cur || cur.result === '*') return;
    const idx = s.gameOrder.indexOf(s.gameId);
    const next = s.gameOrder.slice(idx + 1).find(id => s.games[id].result === '*' && s.games[id].plies.length > 0);
    if (!next) return;
    set({ gameId: next, guess: null, peekedPly: null, viewPly: null, revealed: 0, resultVisible: false, preview: null, analysis: null, ...pauseFor(next) });
    recomputeReveal();
    track('game_select', { how: 'auto', board: s.gameOrder.indexOf(next) + 1 });
  };

  /** Everything that belongs to the game on the board, back to nothing. */
  const CLEAN_BOARD = {
    guess: null,
    peekedPly: null,
    analysis: null,
    revealed: 0,
    resultVisible: false,
    viewPly: null,
    preview: null,
    nextUp: null,
  } satisfies Partial<State>;

  /** Shows a linked position once, never beyond what this viewer may see. */
  const showLinkedPly = () => {
    if (!linkedPlyPending || LINKED_PLY === undefined) return;
    linkedPlyPending = false;
    get().setViewPly(LINKED_PLY);
  };

  /** Asks for the open game on its own. */
  const readOpenGame = async () => {
    const { roundId, gameId } = get();
    if (!roundId || !gameId) return;
    gameAskedAt = Date.now();
    try {
      const pgn = await getGamePgn(roundId, gameId, true);
      if (get().gameId === gameId) {
        ingest(roundId, pgn, 'poll');
        showLinkedPly();
      }
    } catch {
      // the feed of the round, or the next look at the lists, brings it
    }
  };

  /** Opens a round's feed. `follow` says whether the page keeps moving on with the match afterwards. */
  const openRound = (id: string, follow: boolean, how: 'initial' | 'manual' | 'auto') => {
    stopFeed?.();
    stopAutoplay();
    rawById.clear();
    boardChosenByHand = false;
    window.clearTimeout(revealTimer);
    set({
      roundId: id,
      games: {},
      gameOrder: [],
      gameId: undefined,
      ...CLEAN_BOARD,
      paused: false,
      pausePly: 0,
      autoplayMs: 0,
      followLatest: follow,
      feed: 'connecting',
    });
    if (how !== 'initial') track('game_select', { how, game_no: get().rounds.findIndex(r => r.id === id) + 1 });
    let firstData = true;
    stopFeed = followRound(
      id,
      (pgn, via) => {
        ingest(id, pgn, via);
        if (firstData) {
          firstData = false;
          void syncThinkTime(id);
        }
      },
      feed => {
        set({ feed });
        if (feed === 'polling' && !feedFallbackSent) {
          feedFallbackSent = true;
          track('feed_fallback');
        }
      },
    );
  };

  /**
   * Notices when a later game is live or about to start. The viewer gets a
   * short announcement; unless they decline, are browsing earlier moves, or
   * are still watching an unfinished game, the page then opens it by itself.
   * Nothing is announced while paused, so a spoiler-free viewer learns nothing.
   */
  const checkNextUp = () => {
    const s = get();
    if (FORCED_ROUND_ID || !s.roundId) return;
    const live = liveRoundOf(s.rounds);
    const curIdx = s.rounds.findIndex(r => r.id === s.roundId);
    const liveIdx = live ? s.rounds.findIndex(r => r.id === live.id) : -1;
    if (!live || liveIdx <= curIdx || s.paused || live.id === declinedRoundId) {
      if (s.nextUp) set({ nextUp: null });
      return;
    }
    const cur = s.gameId ? s.games[s.gameId] : undefined;
    const stillPlaying = !!cur && cur.result === '*' && cur.plies.length > 0;
    const idle = s.viewPly === null && !s.preview && !s.analysis && !stillPlaying;
    const now = Date.now();
    if (!s.nextUp || s.nextUp.roundId !== live.id || !idle) {
      // (Re)start the countdown; while the viewer is busy it keeps restarting.
      set({ nextUp: { roundId: live.id, since: now } });
      return;
    }
    if (s.followLatest && now - s.nextUp.since >= AUTO_SWITCH_SEC * 1000) openRound(live.id, true, 'auto');
  };

  const loadMatchGames = async () => {
    try {
      const pgn = await getTournamentPgn(TOUR_ID);
      const matchGames: MatchGame[] = [];
      for (const chunk of splitGames(pgn)) {
        const g = parseGame(chunk, undefined, 0);
        if (!g) continue;
        matchGames.push({
          roundNo: parseInt(g.round, 10) || matchGames.length + 1,
          white: g.white,
          black: g.black,
          result: g.result,
          moves: g.plies.map(p => p.uci),
          sans: g.plies.map(p => p.san),
          opening: g.opening,
        });
      }
      set({ matchGames });
    } catch {
      // schedule still renders without colours and results
    }
  };

  const loadStreamFeeds = async () => {
    try {
      set({ streamFeeds: await fetchStreamFeeds(STREAM_PRESETS.map(p => p.channelId)) });
    } catch {
      // presets fall back to pinned videos and each channel's live stream
    }
  };

  const loadTournament = async (first: boolean) => {
    try {
      const data = await getTournament(TOUR_ID);
      set({ tour: data.tour, rounds: data.rounds });
      if (first) {
        // A shared link (?parti=3) or a test override (?round=) opens that game and does not wander off.
        const forced =
          (FORCED_ROUND_ID && data.rounds.find(r => r.id === FORCED_ROUND_ID)?.id) || (LINKED_GAME_NO && data.rounds[LINKED_GAME_NO - 1]?.id);
        const pick =
          forced ||
          liveRoundOf(data.rounds)?.id ||
          data.defaultRoundId ||
          data.rounds.find(r => !r.finished)?.id ||
          data.rounds[data.rounds.length - 1]?.id;
        if (pick) openRound(pick, !forced, 'initial');
      } else {
        checkNextUp();
      }
    } catch {
      if (first) {
        set({ loadError: true });
        window.setTimeout(() => void loadTournament(true), 4000);
      }
    }
  };

  return {
    rounds: [],
    games: {},
    gameOrder: [],
    feed: 'connecting',
    loadError: false,
    feds: {},
    matchGames: [],
    streamFeeds: {},
    revealed: 0,
    resultVisible: false,
    viewPly: null,
    flipped: false,
    paused: false,
    pausePly: 0,
    autoplayMs: 0,
    preview: null,
    analysis: null,
    guess: null,
    guessLog: readJson<Record<string, GuessEntry[]>>(GUESS_KEY, {}),
    peekedPly: null,
    streamUncovered: false,
    view: 'live',
    followLatest: true,
    nextUp: null,
    // Stream synchronization was removed. Old saved delays must not silently hold back the board.
    settings: { ...DEFAULTS, ...savedSettings, engineLines: engineLineCount(savedSettings?.engineLines), delaySec: 0 },

    init: () => {
      if (started) return;
      started = true;
      void loadStreamFeeds();
      window.setInterval(() => void loadStreamFeeds(), 10 * 60000);
      if (IS_MATCH) {
        void loadTournament(true);
        void loadMatchGames();
        window.setInterval(() => void loadTournament(false), 60000);
        window.setInterval(() => void loadMatchGames(), 180000);
        // Start times and the announcement countdown are checked locally, without a request.
        window.setInterval(checkNextUp, 2000);
      }
      // Back from another tab: a move played meanwhile is on its way, and the clock of the one on the board may
      // have been held back too. Ask Lichess when the last move was played, now and for what arrives next.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        backAt = Date.now();
        const { roundId } = get();
        if (!IS_MATCH) clockUnsure = true;
        else if (roundId) void syncThinkTime(roundId);
      });
    },

    selectRound: id => {
      // Picking the game that is live (or the newest one) keeps following the match.
      const { rounds } = get();
      const live = liveRoundOf(rounds);
      const newest = live?.id ?? [...rounds].reverse().find(r => r.finished || r.ongoing)?.id;
      openRound(id, !FORCED_ROUND_ID && id === newest, 'manual');
    },

    goToRound: id => openRound(id, true, 'manual'),

    openBoard: (board, tour, how, follow) => {
      const before = get();
      if (before.gameId === board.id) return;
      stopAutoplay();
      window.clearTimeout(revealTimer);
      clockUnsure = true;
      const sameRound = before.roundId === board.roundId;
      if (!sameRound) {
        stopFeed?.();
        stopFeed = undefined;
        rawById.clear();
        rawAt.clear();
      }
      const feds = { ...before.feds };
      for (const p of [board.white, board.black]) if (p.fideId && p.fed) feds[p.fideId] = p.fed;
      const raw = rawById.get(board.id);
      const known = raw ? parseGame(raw, before.games[board.id], rawAt.get(board.id) ?? 0) : undefined;
      set({
        ...CLEAN_BOARD,
        tour: tour.tour,
        rounds: tour.rounds,
        roundId: board.roundId,
        games: { ...(sameRound ? before.games : {}), ...(known ? { [board.id]: known } : {}) },
        gameOrder: known ? [board.id] : [],
        gameId: board.id,
        feds,
        followLatest: follow,
        loadError: false,
        ...pauseFor(board.id),
      });
      recomputeReveal();
      if (known) {
        showLinkedPly();
        get().noteBoard(board);
      }
      if (how !== 'initial') track('game_select', { how, game_no: selectRoundNo(get()), board: board.no });
      const roundOver = !!tour.rounds.find(r => r.id === board.roundId)?.finished;
      // A round that is being played hands over every move by itself, this game's included; a finished one is read once.
      if (!known || !stopFeed) void readOpenGame();
      if (sameRound && stopFeed) return;
      if (roundOver) {
        set({ feed: 'live' });
        return;
      }
      stopFeed = followRound(
        board.roundId,
        (pgn, via) => {
          ingest(board.roundId, pgn, via);
          showLinkedPly();
        },
        feed => {
          set({ feed });
          if (feed === 'polling' && !feedFallbackSent) {
            feedFallbackSent = true;
            track('feed_fallback');
          }
        },
        () => {
          const { roundId, gameId } = get();
          return roundId === board.roundId && gameId ? getGamePgn(roundId, gameId) : Promise.resolve('');
        },
      );
    },

    noteBoard: board => {
      const s = get();
      const g = s.gameId === board.id ? s.games[board.id] : undefined;
      if (!g) return;
      const last = g.plies[g.plies.length - 1];
      if (clockUnsure && last && board.movedAt !== undefined && last.fen.split(' ')[0] === board.fen.split(' ')[0]) {
        clockUnsure = false;
        const plies = [...g.plies.slice(0, -1), { ...last, seenAt: board.movedAt }];
        set({ games: { ...s.games, [g.id]: { ...g, plies } } });
        recomputeReveal();
      }
      const missed = board.plies > (last ? pliesOf(last.fen) : pliesOf(g.initialFen)) || (board.result !== '*' && g.result === '*');
      if (missed && Date.now() - gameAskedAt > 3000) void readOpenGame();
    },

    announceBoard: board => {
      const { nextUp } = get();
      if (!board) {
        if (nextUp) set({ nextUp: null });
      } else if (nextUp?.board?.id !== board.id) set({ nextUp: { roundId: board.roundId, since: Date.now(), board } });
    },

    stayHere: () => {
      declinedRoundId = get().nextUp?.roundId;
      set({ nextUp: null, followLatest: false });
      track('next_game_dismiss');
    },

    selectGame: id => {
      stopAutoplay();
      boardChosenByHand = true;
      set({ gameId: id, guess: null, peekedPly: null, viewPly: null, revealed: 0, resultVisible: false, preview: null, analysis: null, ...pauseFor(id) });
      recomputeReveal();
    },

    // Going to a move of the game always leaves the viewer's own line. `null` is the newest visible move.
    setViewPly: n => {
      const { revealed, gameId, viewPly, preview, analysis } = get();
      const next = n === null || n >= revealed ? null : Math.max(0, n);
      if (next === viewPly && !preview && !analysis) return; // already there
      set({ viewPly: next, preview: null, analysis: null });
      if (n !== null && gameId && !browsedGames.has(gameId)) {
        browsedGames.add(gameId);
        track('move_browse');
      }
    },

    step: delta => {
      const { viewPly, revealed, paused, preview, analysis } = get();
      if (preview) {
        set({ preview: null });
        return;
      }
      if (analysis) {
        // Inside the viewer's own line the arrows walk that line.
        if (delta > 0) {
          if (analysis.cursor < analysis.moves.length) set({ analysis: { ...analysis, cursor: analysis.cursor + 1 } });
        } else if (analysis.cursor > 0) {
          set({ analysis: { ...analysis, cursor: analysis.cursor - 1 } });
        } else {
          // Back from its starting position: the line is left behind and the game is stepped back.
          const n = Math.max(0, Math.min(revealed, analysis.rootPly) - 1);
          set({ analysis: null, viewPly: n >= revealed ? null : n });
        }
        return;
      }
      if (delta > 0 && viewPly === null && paused) {
        get().revealNext();
        return;
      }
      const cur = viewPly ?? revealed;
      const n = Math.max(0, Math.min(revealed, cur + delta));
      // Back at the first position, or forward at the newest: nothing to do, and nothing is touched.
      if (n === cur) return;
      set({ viewPly: n >= revealed ? null : n });
      const { gameId } = get();
      if (gameId && !browsedGames.has(gameId)) {
        browsedGames.add(gameId);
        track('move_browse');
      }
    },

    toggleFlip: () => set(s => ({ flipped: !s.flipped })),

    pause: () => {
      stopAutoplay();
      set(s => ({ paused: true, pausePly: s.revealed, autoplayMs: 0, streamUncovered: false, nextUp: null }));
      persistPause();
      pauseReveals = 0;
      const g = selectGameData(get());
      track('pause_start', { at_move: Math.ceil(get().revealed / 2), game_over: !!g && g.result !== '*' });
    },

    resume: () => {
      stopAutoplay();
      set({ paused: false, autoplayMs: 0, viewPly: null, preview: null, analysis: null });
      persistPause();
      recomputeReveal();
      track('pause_end', { reason: 'go_live', moves_revealed: pauseReveals });
    },

    revealNext: () => {
      const s = get();
      const g = s.gameId ? s.games[s.gameId] : undefined;
      if (!s.paused || !g) return;
      const available = delayedCount(g, s.settings.delaySec);
      if (s.pausePly + 1 >= available) {
        // Caught up with everything that has been played: back to live.
        stopAutoplay();
        set({ paused: false, autoplayMs: 0, viewPly: null, preview: null, analysis: null });
        track('pause_end', { reason: 'caught_up', moves_revealed: pauseReveals + 1 });
      } else {
        set({ pausePly: s.pausePly + 1, viewPly: null, preview: null, analysis: null });
      }
      pauseReveals++;
      persistPause();
      recomputeReveal();
    },

    restart: () => {
      stopAutoplay();
      set({ paused: true, pausePly: 0, autoplayMs: 0, viewPly: null, preview: null, analysis: null, nextUp: null });
      persistPause();
      recomputeReveal();
      pauseReveals = 0;
      track('pause_restart');
    },

    setAutoplay: ms => {
      stopAutoplay();
      set({ autoplayMs: ms });
      if (ms > 0) track('pause_autoplay', { interval_ms: ms });
      if (ms > 0) {
        autoplayTimer = window.setInterval(() => {
          if (!get().paused) stopAutoplay();
          else get().revealNext();
        }, ms);
      }
    },

    makeGuess: move => {
      const s = get();
      const g = selectGameData(s);
      if (!g || !canGuess(s)) return;
      // Checked again here: only a legal move in the position on the board can be a prediction.
      const fen = s.revealed === 0 ? g.initialFen : g.plies[s.revealed - 1].fen;
      const legal = moveByUci(fen, move.uci);
      if (!legal) return;
      set({ guess: { gameId: g.id, forPly: s.revealed + 1, uci: legal.uci, san: legal.san, from: legal.from, to: legal.to, fenAfter: legal.fen } });
    },

    clearGuess: () => set({ guess: null }),

    peekEngine: () => set(s => ({ peekedPly: s.revealed, guess: null })),

    setPreview: p => {
      // Another game's position takes the board, so a line of the viewer's own ends there.
      set(p ? { preview: p, analysis: null } : { preview: null });
      if (p) track('similar_preview');
    },

    analysisMove: uci => {
      const s = get();
      const g = selectGameData(s);
      if (!g || s.view !== 'live' || s.preview) return false;
      const current = s.analysis && s.analysis.gameId === g.id ? s.analysis : undefined;
      const shown = selectShownPly(s);
      const ply = shown > 0 ? g.plies[shown - 1] : undefined;
      // The position on the board right now: the line's, or the game's.
      const from = current ? analysisPosition(current).fen : (ply?.fen ?? g.initialFen);
      const move = moveByUci(from, uci);
      if (!move) return false;
      const line: Analysis = current ?? {
        gameId: g.id,
        rootPly: shown,
        rootFen: from,
        rootLastMove: ply ? [ply.from, ply.to] : undefined,
        rootCheck: !!ply?.check,
        revealedAtStart: s.revealed,
        moves: [],
        cursor: 0,
      };
      // A move from the middle of the line replaces what came after it.
      const moves = [...line.moves.slice(0, line.cursor), move];
      // Auto-play would keep showing game moves under the line, so it stops here.
      stopAutoplay();
      set({ analysis: { ...line, moves, cursor: moves.length }, autoplayMs: 0 });
      if (!current) track('analysis_start', { from: s.viewPly === null ? 'newest' : 'earlier' });
      return true;
    },

    analysisGoto: n => {
      const a = get().analysis;
      if (!a) return;
      const cursor = Math.max(0, Math.min(a.moves.length, Math.trunc(n)));
      if (cursor !== a.cursor) set({ analysis: { ...a, cursor } });
    },

    closeAnalysis: () => {
      const { analysis, revealed } = get();
      if (!analysis) return;
      // Back to where the line started, as far as that is still among the visible moves.
      set({ analysis: null, viewPly: analysis.rootPly >= revealed ? null : analysis.rootPly });
    },

    setView: v => {
      if (get().view === v) return;
      set({ view: v, preview: null });
      trackView(v);
    },

    setStreamUncovered: v => {
      set({ streamUncovered: v });
      if (v) track('stream_uncover');
    },

    setSetting: (key, value) => {
      const settings = { ...get().settings, [key]: key === 'engineLines' ? engineLineCount(value) : value };
      writeJson(SETTINGS_KEY, settings);
      set({ settings });
      if (key === 'delaySec') {
        recomputeReveal();
        // the slider fires on every step; record where it comes to rest
        window.clearTimeout(delayTrackTimer);
        delayTrackTimer = window.setTimeout(() => track('sync_delay_set', { seconds: get().settings.delaySec }), 1500);
      } else if (key === 'guessMode') {
        if (!value) set({ guess: null, peekedPly: null });
        track('guess_mode', { on: !!value });
      } else if (key === 'streamId') track('stream_select', { stream: String(value) });
      else if (key === 'streamHidden') track('stream_toggle', { hidden: !!value });
      else if (key !== 'sideWidth' && key !== 'videoHeight' && key !== 'leftHidden' && key !== 'engineLines') track('setting_change', { setting: key, value: String(value) });
    },
  };
});

/** The viewer paused this game, or opens every game paused: nothing about how it stands may be shown anywhere. */
export const isHeldBack = (gameId: string, s: State): boolean => s.settings.spoilerShield || pauses[gameId] !== undefined || (s.paused && s.gameId === gameId);

export const selectGameData = (s: State): GameData | undefined => (s.gameId ? s.games[s.gameId] : undefined);

/**
 * Whether the move after the newest visible one can be predicted now: guess
 * mode on, the game not known to be over, and this move not given up. It is
 * about the game, not about the board: what the board shows (an earlier
 * move, a line of the viewer's own, another game's position) plays no part.
 */
export const canGuess = (s: State): boolean => {
  const g = selectGameData(s);
  return !!g && s.settings.guessMode && s.view === 'live' && !s.resultVisible && s.peekedPly !== s.revealed;
};

/** The position a prediction is about: the newest visible one of the game, whatever the board shows. */
export const selectGuessFen = (s: State): string | undefined => {
  const g = selectGameData(s);
  return g ? (s.revealed > 0 ? g.plies[s.revealed - 1].fen : g.initialFen) : undefined;
};

/**
 * In the prediction tab, the references (what masters played, what the engine
 * prefers) wait until the viewer has predicted this move. Nothing outside
 * that tab is held back.
 */
export const referencesHeld = (s: State): boolean => canGuess(s) && !(s.guess && s.guess.gameId === s.gameId && s.guess.forPly === s.revealed + 1);

/** Ply currently shown on the board. */
export const selectShownPly = (s: State): number => Math.min(s.viewPly ?? s.revealed, s.revealed);

/** 1-based game number of the selected round. */
export const selectRoundNo = (s: State): number => s.rounds.findIndex(r => r.id === s.roundId) + 1;

/**
 * Whether the position on the board can be linked. A link names a game of the
 * match by its round number and a half-move, and nothing says which board, so
 * it only leads to the right game when the round has exactly one. On a day
 * with several boards (tie-breaks) there is no share action for the match.
 */
export const canSharePosition = (s: State): boolean => {
  // A line of the viewer's own cannot be put into a link, and a link to some game move would not be what is on the board.
  if (s.analysis) return false;
  // A board of the event has an address of its own. A broadcast opened with ?tour= does not travel with a link.
  if (!IS_MATCH) return TOUR_ID === EVENT_TOUR_ID && !!s.gameId && !!s.games[s.gameId];
  if (selectRoundNo(s) < 1 || !s.gameId) return false;
  const known = Object.keys(s.games);
  return known.length === 1 && known[0] === s.gameId;
};

export interface ClockView {
  white?: number;
  black?: number;
  /** Side whose clock is counting down right now. */
  running?: 'white' | 'black';
  /**
   * Seconds the side to move has spent on this move so far. Only where it is
   * known when the last move was played; never a count from when the page opened.
   */
  thinking?: number;
}

/** Clocks as of ply `shown`. At the live edge the side to move ticks in real time. */
export const clocksAt = (g: GameData, shown: number, ticking: boolean, delaySec: number): ClockView => {
  let white = g.initialClock;
  let black = g.initialClock;
  for (let i = 0; i < shown; i++) {
    const p = g.plies[i];
    if (p.clk === undefined) continue;
    if (i % 2 === 0) white = p.clk;
    else black = p.clk;
  }
  const whiteStarts = g.initialFen.split(' ')[1] !== 'b';
  const sideToMove: 'white' | 'black' = (shown % 2 === 0) === whiteStarts ? 'white' : 'black';
  if (!ticking || shown === 0) return { white, black };
  const last = g.plies[shown - 1];
  let thinking: number | undefined;
  if (last.seenAt > 0) {
    const elapsed = Math.max(0, (Date.now() - delaySec * 1000 - last.seenAt) / 1000);
    if (sideToMove === 'white' && white !== undefined) white = Math.max(0, white - elapsed);
    if (sideToMove === 'black' && black !== undefined) black = Math.max(0, black - elapsed);
    thinking = elapsed;
  }
  return { white, black, running: sideToMove, thinking };
};

export interface MatchScore {
  a: PlayerInfo;
  b: PlayerInfo;
  aPoints: number;
  bPoints: number;
  played: number;
}

/**
 * Result of a match game as the viewer is allowed to see it: the game being
 * watched honours the sync delay and pause, and while paused later games stay hidden.
 */
export const visibleResult = (s: State, mg: MatchGame): string => {
  const currentRoundNo = selectRoundNo(s);
  const live = selectGameData(s);
  if (mg.roundNo === currentRoundNo && live) return s.resultVisible ? live.result : '*';
  if (s.paused && currentRoundNo > 0 && mg.roundNo > currentRoundNo) return '*';
  return mg.result;
};

export const samePlayer = (x: PlayerInfo, y: PlayerInfo): boolean => (x.fideId && y.fideId ? x.fideId === y.fideId : x.name === y.name);

/** How a game of the match stands, as far as this viewer may know. */
export type GameStatus = 'done' | 'live' | 'paused' | 'hidden' | 'ahead';

export interface GameRow {
  /** 1-based number of the game in the match. */
  n: number;
  roundId: string;
  /** The game that is open on the board. */
  current: boolean;
  /** A day with several boards: there is no single result for the round. */
  several: boolean;
  white?: PlayerInfo;
  black?: PlayerInfo;
  /** '*' unless the result may be shown. */
  result: string;
  status: GameStatus;
  /** Which of the two players won, in the order of the match score. */
  winner?: 'a' | 'b';
  /** Full move reached in the open game while it is live. */
  move?: number;
  startsAt?: number;
  tiebreak: boolean;
}

/**
 * The games of the match in order, with what may be shown of each: the open
 * game honours the delay and the pause, and while paused later games that
 * have a result stay hidden, so the list never gives the score away.
 */
export const selectGameRows = (s: State): GameRow[] => {
  const roundNo = selectRoundNo(s);
  const open = selectGameData(s);
  const score = selectScore(s);
  return s.rounds.map((r, i) => {
    const n = i + 1;
    const mg = s.matchGames.find(g => g.roundNo === n);
    const current = r.id === s.roundId;
    const several = current && s.gameOrder.length > 1;
    const white = current && open && !several ? open.white : mg?.white;
    const black = current && open && !several ? open.black : mg?.black;
    const result = several ? '*' : current && open ? (s.resultVisible ? open.result : '*') : mg ? visibleResult(s, mg) : '*';
    const done = result !== '*';
    const hidden = s.paused && roundNo > 0 && n > roundNo && !!mg && mg.result !== '*';
    const live = !done && !hidden && (current ? s.revealed > 0 && !s.paused : !!r.ongoing);
    const status: GameStatus = done ? 'done' : hidden ? 'hidden' : live ? 'live' : current && s.paused ? 'paused' : 'ahead';
    const won = result === '1-0' ? white : result === '0-1' ? black : undefined;
    return {
      n,
      roundId: r.id,
      current,
      several,
      white,
      black,
      result,
      status,
      winner: won && score ? (samePlayer(won, score.a) ? 'a' : 'b') : undefined,
      move: live && current && !several ? Math.ceil(s.revealed / 2) : undefined,
      startsAt: r.startsAt,
      tiebreak: IS_MATCH && n > GAMES_IN_MATCH,
    };
  });
};

/**
 * The match as it stood before the open game: each player's points from the
 * earlier games, and the games left counting this one. Only earlier games
 * count, so neither the open game's result nor anything played later can
 * reach whatever is built on this, paused or not. Undefined outside the
 * scheduled games of the match.
 */
export const selectStakes = (s: State): { points: Record<string, number>; gamesLeft: number } | undefined => {
  const roundNo = selectRoundNo(s);
  if (!IS_MATCH || roundNo < 1 || roundNo > GAMES_IN_MATCH) return undefined;
  const points: Record<string, number> = {};
  for (const mg of s.matchGames) {
    if (mg.roundNo >= roundNo) continue;
    const pts = resultPoints(mg.result);
    if (!pts) continue;
    if (mg.white.fideId) points[mg.white.fideId] = (points[mg.white.fideId] ?? 0) + pts[0];
    if (mg.black.fideId) points[mg.black.fideId] = (points[mg.black.fideId] ?? 0) + pts[1];
  }
  return { points, gamesLeft: GAMES_IN_MATCH - (roundNo - 1) };
};

export const selectScore = (s: State): MatchScore | undefined => {
  if (!s.matchGames.length) return undefined;
  const first = s.matchGames[0];
  // Champion first; otherwise game 1's White.
  const firstIsA = first.black.fideId !== CHAMPION_FIDE_ID;
  const a = firstIsA ? first.white : first.black;
  const b = firstIsA ? first.black : first.white;
  const same = samePlayer;
  let aPoints = 0;
  let bPoints = 0;
  let played = 0;
  for (const mg of s.matchGames) {
    if (IS_MATCH && mg.roundNo > GAMES_IN_MATCH) continue; // tie-breaks are scored separately
    const pts = resultPoints(visibleResult(s, mg));
    if (!pts) continue;
    played++;
    const whiteIsA = same(mg.white, a);
    aPoints += whiteIsA ? pts[0] : pts[1];
    bPoints += whiteIsA ? pts[1] : pts[0];
  }
  return { a, b, aPoints, bPoints, played };
};
