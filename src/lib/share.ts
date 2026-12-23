// Links a visitor can pass on.
//
// A shared link is built from nothing but the address of the site and either two
// small numbers or Lichess' ids of a round and a game. It is never derived from the address in the browser, so whatever
// that address carries (an own-visit marker, a test flag, where the visitor
// came from, a test broadcast) cannot travel with it.

/** Largest values a link may carry; the same bounds apply when a link is read. */
export const MAX_GAME_NO = 40;
export const MAX_PLY = 600;

/** One board of an event: Lichess' ids of the round and of the game. */
export interface BoardRef {
  roundId: string;
  gameId: string;
}

const boardRef = (value: string | null): BoardRef | undefined => {
  const m = /^([A-Za-z0-9]{8})\.([A-Za-z0-9]{8})$/.exec(value ?? '');
  return m ? { roundId: m[1], gameId: m[2] } : undefined;
};

export interface ShareTarget {
  /** 1-based game number of the match. */
  gameNo?: number;
  /** The board of an event, instead of a game number. */
  board?: BoardRef;
  /** Half-moves played in the position to show (0 is the starting position). */
  ply?: number;
}

const inRange = (n: number | undefined, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/**
 * The address links are built on: the public address when one is configured
 * (the page visitors see, when this site sits inside another), otherwise this
 * deployment's own. Only the origin and the path survive: no user name or
 * password, no query, no fragment.
 */
export const shareBase = (publicUrl: string | undefined, own: { origin: string; basePath: string }): string => {
  if (publicUrl) {
    try {
      const u = new URL(publicUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin + u.pathname;
    } catch {
      // not an address: fall through to this deployment's own
    }
  }
  return own.origin + (own.basePath.startsWith('/') ? own.basePath : `/${own.basePath}`);
};

/**
 * The link for what is on screen: one game and one position of it.
 * Out-of-range or missing numbers are left out rather than guessed, and a
 * position without its game is never linked.
 */
export const buildShareUrl = (target: ShareTarget, publicUrl: string | undefined, own: { origin: string; basePath: string }): string => {
  if (target.board) {
    // On this deployment's own address: the page around it hands on the links to the match, and does not know these.
    const id = `${target.board.roundId}.${target.board.gameId}`;
    const base = shareBase(undefined, own);
    if (!boardRef(id)) return base;
    const query = new URLSearchParams({ oyun: id });
    if (inRange(target.ply, 0, MAX_PLY)) query.set('hamle', String(target.ply));
    return `${base}?${query.toString()}`;
  }
  const base = shareBase(publicUrl, own);
  if (!inRange(target.gameNo, 1, MAX_GAME_NO)) return base;
  const query = new URLSearchParams({ parti: String(target.gameNo) });
  if (inRange(target.ply, 0, MAX_PLY)) query.set('hamle', String(target.ply));
  return `${base}?${query.toString()}`;
};

const wholeNumber = (value: string | null, min: number, max: number): number | undefined => {
  if (!value || !/^\d{1,3}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
};

/** Reads what a shared link names from a query string. Anything malformed or out of range is ignored. */
export const readShareParams = (search: string): { gameNo?: number; ply?: number; board?: BoardRef } => {
  const params = new URLSearchParams(search);
  const board = boardRef(params.get('oyun'));
  return { gameNo: wholeNumber(params.get('parti'), 1, MAX_GAME_NO), ply: wholeNumber(params.get('hamle'), 0, MAX_PLY), ...(board ? { board } : {}) };
};
