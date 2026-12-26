import { pointsOf, type Board, type BoardSide, type EventRound, type Section } from './event';
import { fold, rosterPlayer, type Player } from './players';
import type { Published } from './standings';

const key = (name: string, fed?: string) => (fed ?? '') + '/' + fold(name);
const idOf = (p: BoardSide) => p.fideId ?? 'name:' + key(p.name, p.fed);

export function profilePlayer(p: BoardSide, section: Section): Player {
  return rosterPlayer(p.fideId) ?? { id: idOf(p), name: p.name, title: p.title, fed: p.fed, women: section.women };
}

/** Total through the game being viewed. A replay must never inherit results from later rounds.
 * Published totals include byes. For unpublished rounds only a complete run of known results counts. */
export function roundScores(
  section: Section, rounds: EventRound[], n: number, boards: Record<string, Board[]>,
  published: Published | undefined, hidden: (id: string) => boolean,
) {
  const swiss = section.phase === 'rapid' || section.phase === 'blitz';
  const base = published && published.round <= n ? published : undefined;
  const official = new Map<string, number | undefined>();
  for (const row of base?.rows ?? []) {
    const k = key(row.name, row.fed);
    official.set(k, official.has(k) ? undefined : row.points);
  }
  const history = new Map<string, Map<number, number>>();
  const protectedIds = new Set<string>();
  for (const round of rounds) {
    if (round.n > n) break;
    for (const part of round.parts) for (const game of boards[part.roundId] ?? []) {
      const held = hidden(game.id);
      for (const side of ['white', 'black'] as const) {
        const id = idOf(game[side]);
        if (held) protectedIds.add(id);
        const result = pointsOf(game, side);
        if (round.n === n || result === undefined) continue;
        let record = history.get(id);
        if (!record) history.set(id, (record = new Map()));
        record.set(round.n, result);
      }
    }
  }
  const score = (board: Board, side: 'white' | 'black') => {
    const p = board[side];
    const id = idOf(p);
    if (!swiss || protectedIds.has(id) || hidden(board.id)) return undefined;
    const player = profilePlayer(p, section);
    const seeded = official.get(key(player.name, player.fed)) ?? official.get(key(p.name, p.fed));
    let total = seeded ?? 0;
    const through = seeded !== undefined && base ? base.round : 0;
    if (through === n) return total;
    for (let i = through + 1; i < n; i++) {
      const points = history.get(id)?.get(i);
      if (points === undefined) return undefined;
      total += points;
    }
    return total + (pointsOf(board, side) ?? 0);
  };
  return { section, n, score, swiss };
}
export type RoundScores = ReturnType<typeof roundScores>;
