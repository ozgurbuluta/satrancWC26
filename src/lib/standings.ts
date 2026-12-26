import { pointsOf, stateOf, type Board, type BoardSide, type EventRound, type Section } from './event';
import { fold, rosterPlayer, type Player } from './players';

export interface Published {
  round: number;
  rows: { rank: number; seed: number; name: string; fed: string; rating: number; points: number }[];
}
export interface Appearance {
  board: Board;
  side: 'white' | 'black';
  round: EventRound;
  points?: number;
}
export interface Entry {
  player: Player;
  games: Appearance[];
  points: number;
  rank?: number;
  rating?: number;
  // A published row that could not be linked to a FIDE id is never starred as if it had one.
  seed?: number;
  win: number;
  draw: number;
  loss: number;
  active: boolean;
}

export function eventRating(p: Player, section: Section) {
  return section.phase === 'rapid' ? p.rapid : p.blitz;
}

export function inSection(p: Player, section: Section) {
  return p.women === section.women && !!eventRating(p, section);
}

const keyOf = (name: string, fed?: string) => (fed ?? '') + '/' + fold(name);
const makeEntry = (player: Player, rating?: number): Entry =>
  ({ player, rating, games: [], points: 0, win: 0, draw: 0, loss: 0, active: false });

export function standings(
  section: Section, rounds: EventRound[], boards: Record<string, Board[]>, players: Player[],
  published: Published | undefined, officialOnly: boolean, hidden: (id: string) => boolean,
) {
  const names = new Map<string, Player | null>();
  const remember = (p: Player) => {
    const key = keyOf(p.name, p.fed);
    if (names.has(key) && names.get(key)?.id !== p.id) names.set(key, null);
    else names.set(key, p);
  };
  for (const p of players) remember(p);
  const all = new Map<string, Entry>();
  const get = (p: Player, rating?: number) => {
    let item = all.get(p.id);
    if (!item) all.set(p.id, (item = makeEntry(p, rating ?? eventRating(p, section))));
    return item;
  };
  const sidePlayer = (p: BoardSide): Player => {
    const known = p.fideId ? rosterPlayer(p.fideId) : names.get(keyOf(p.name, p.fed));
    if (known) return known;
    const player = { id: p.fideId ?? 'name:' + keyOf(p.name, p.fed), name: p.name, fed: p.fed, title: p.title, women: section.women };
    if (p.fideId) remember(player);
    return player;
  };
  const seen = new Set<string>();
  const played = rounds.filter(r => r.finished || r.ongoing || r.parts.some(part => boards[part.roundId]?.length));
  let shield = false;
  let waiting = 0;
  let missingAfter = 0;
  for (const round of played) {
    const incomplete = round.parts.length < section.parts.length ||
      round.parts.some(p => !boards[p.roundId] || (round.finished && !boards[p.roundId].length));
    if (incomplete) {
      waiting++;
      if (!published || round.n > published.round) missingAfter++;
    }
    for (const part of round.parts) for (const board of boards[part.roundId] ?? []) {
      if (seen.has(board.id)) continue;
      seen.add(board.id);
      const held = hidden(board.id);
      if (held) shield = true;
      for (const side of ['white', 'black'] as const) {
        const item = get(sidePlayer(board[side]), board[side].rating);
        item.games.push({ board, side, round, points: held ? undefined : pointsOf(board, side) });
      }
    }
  }
  // Match only an unambiguous name and federation. Seed numbers can change between competitions.
  if (published) {
    for (const row of published.rows) {
      const who = names.get(keyOf(row.name, row.fed));
      const p = who ?? all.get('name:' + keyOf(row.name, row.fed))?.player ??
        { id: 'seed:' + row.seed, name: row.name, fed: row.fed, women: section.women };
      const item = get(p, row.rating);
      item.seed = row.seed;
      item.points = row.points;
      item.rank = row.rank;
    }
  }
  if (!all.size && !published && section.phase !== 'final') {
    for (const player of players) if (inSection(player, section)) get(player);
  }
  const official = !!published && officialOnly;
  const through = official ? published.round : Infinity;
  const entries = [...all.values()].filter(e => !official || e.seed !== undefined);
  let results = 0;
  for (const e of entries) {
    for (const g of e.games) {
      if (g.round.n > through) continue;
      if (g.points === undefined) {
        if (stateOf(g.board) === 'live') e.active = true;
        continue;
      }
      if (g.points === 1) e.win++;
      else if (g.points === 0) e.loss++;
      else e.draw++;
      if (!e.seed || !published || g.round.n > published.round) e.points += g.points;
      results++;
    }
  }
  // Never treat a knockout as a Swiss or give away a paused result in the order of the list.
  const ranked = !shield && section.phase !== 'final' && (official || (missingAfter === 0 && (!!published || results > 0)));
  if (ranked && official) entries.sort((a, b) => a.rank! - b.rank!);
  else {
    entries.sort((a, b) =>
      (ranked ? b.points - a.points : 0) || (b.rating ?? 0) - (a.rating ?? 0) || a.player.name.localeCompare(b.player.name));
    entries.forEach((e, i) => {
      e.rank = !ranked ? undefined : i > 0 && e.points === entries[i - 1].points ? entries[i - 1].rank : i + 1;
    });
  }
  return { entries, ranked, shield, waiting, official, played, all };
}
