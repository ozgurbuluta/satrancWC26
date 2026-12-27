import { useMemo } from 'react';
import { useEvent } from '../eventStore';
import { useT } from '../hooks';
import { roundsOf, type Board, type Section } from '../lib/event';
import { displayName, formatPoints, shortName } from '../lib/format';
import { gameRating, profilePlayer, roundScores, type RoundScores } from '../lib/roundScores';
import { isHeldBack, useStore } from '../store';
import { usePublished } from '../usePublished';

/** One calculation per list, shared by every board in that round. */
export function useRoundScores(section?: Section, roundId?: string) {
  const boards = useEvent(s => s.boards);
  const tours = useEvent(s => s.tours);
  const published = usePublished(section?.id);
  const shield = useStore(s => s.settings.spoilerShield);
  const paused = useStore(s => s.paused ? s.gameId : undefined);
  const delayed = useStore(s => s.settings.delaySec > 0 && !s.resultVisible && s.roundId &&
    boards[s.roundId]?.some(b => b.id === s.gameId && b.result !== '*') ? s.gameId : undefined);
  return useMemo(() => {
    if (!section || !roundId) return;
    const rounds = roundsOf(section, tours);
    const round = rounds.find(r => r.parts.some(p => p.roundId === roundId));
    if (!round) return;
    return roundScores(section, rounds, round.n, boards, published, id =>
      shield || id === paused || id === delayed || isHeldBack(id, useStore.getState()));
  }, [section, roundId, tours, boards, published, shield, paused, delayed]);
}

export function useBoardScores(board?: Board) {
  const section = useEvent(s => board && s.sections.find(c => c.parts.some(p => p.tourId === board.tourId)));
  return useRoundScores(section, board?.roundId);
}

export function PlayerLink({ board, side, scores, large = false }: {
  board: Board; side: 'white' | 'black'; scores?: RoundScores; large?: boolean;
}) {
  const t = useT();
  const p = board[side];
  const name = displayName(p);
  const short = shortName(p);
  if (!scores) return <span className={large ? 'name' : 'side-name'}>{large ? name : short}</span>;
  const profile = { player: profilePlayer(p, scores.section), sectionId: scores.section.id, gameId: board.id };
  const points = scores.score(board, side);
  const elo = scores.rating(p);
  const what = [t.playerResults.replace('{name}', name), elo && 'Elo ' + elo].filter(Boolean).join(', ');
  const hint = points === undefined ? what : what + ', ' + t.scoreSoFar.replace('{p}', formatPoints(points)) + ' (' + t.roundNo.replace('{n}', String(scores.n)) + ')';
  return (
    <button type="button" className={'player-link ' + (large ? 'full-player' : 'small-player')}
      aria-haspopup="dialog" title={hint} aria-label={hint} onClick={() => useEvent.setState({ profile })}>
      {large && <span className="name long-name">{name}</span>}
      <span className={large ? 'name short-name' : 'side-name'}>{short}</span>
      {points !== undefined && <span className="tour-points">{formatPoints(points)}{large && <small>{t.pointUnit}</small>}</span>}
      {!large && elo && <span className="pair-elo">Elo {elo}</span>}
      {large && <svg className="player-chevron" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
        <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>}
    </button>
  );
}

/** Resolve a linked or replayed game by its own round, independent of the tournament picker. */
export function BoardPlayer({ side, gameId, fallback, rating }: { side: 'white' | 'black'; gameId: string; fallback: string; rating?: number }) {
  const roundId = useStore(s => s.roundId);
  const board = useEvent(s => roundId ? s.boards[roundId]?.find(b => b.id === gameId) : undefined);
  const scores = useBoardScores(board);
  const result = useStore(s => s.resultVisible ? s.games[gameId]?.result : undefined);
  const elo = (board && scores?.rating(board[side])) ?? gameRating({ name: fallback, rating });
  const shown = board && board.result === '*' && result && result !== '*' ? { ...board, result } : board;
  return <>
    {shown ? <PlayerLink board={shown} side={side} scores={scores} large /> : <span className="name">{fallback}</span>}
    {elo && <span className="rating" aria-label={'Elo ' + elo}>{elo}</span>}
  </>;
}
