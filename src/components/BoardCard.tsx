import { memo } from 'react';
import { pairingName, PairingLabel } from './SectionPicker';
import type { RoundScores } from '../lib/roundScores';
import { PlayerLink, useBoardScores } from './PlayerLink';
import { useFavourites } from '../favourites';
import { useNow, useScoresVersion, useT } from '../hooks';
import { lowClock } from '../lib/clock';
import { scoreOf, winningChances } from '../lib/engine';
import { clockOf, pointsOf, stateOf, type Board, type BoardSide } from '../lib/event';
import { displayName, fedFlag, formatClock, PIECE_ROLES } from '../lib/format';
import { rosterPlayer, type Player } from '../lib/players';
import { isHeldBack, useStore } from '../store';

const at = (file: number, row: number, flipped: boolean) => `left:${(flipped ? 7 - file : file) * 12.5}%;top:${(flipped ? 7 - row : row) * 12.5}%`;

/**
 * The pieces of a position as Chessground draws them: its stylesheet finds them by the name of the element. Written as
 * text, because a page of a hundred boards has three thousand of them and none is ever anything but a picture. Only
 * the letters of `PIECE_ROLES` get this far, so nothing from the feed is written into the page.
 */
const drawing = (fen: string, lastMove: string | undefined, flipped: boolean): string => {
  let html = '';
  if (lastMove && /^[a-h][1-8][a-h][1-8]/.test(lastMove))
    for (const sq of [lastMove.slice(0, 2), lastMove.slice(2, 4)]) html += `<i class="mini-last" style="${at(sq.charCodeAt(0) - 97, 8 - Number(sq[1]), flipped)}"></i>`;
  fen
    .split(' ')[0]
    .split('/')
    .slice(0, 8)
    .forEach((line, row) => {
      let file = 0;
      for (const ch of line) {
        if (/\d/.test(ch)) file += Number(ch);
        else {
          const role = PIECE_ROLES[ch.toLowerCase()];
          if (role && file < 8) html += `<piece class="${ch === ch.toLowerCase() ? 'black' : 'white'} ${role}" style="${at(file, row, flipped)}"></piece>`;
          file++;
        }
      }
    });
  return html;
};

/** A small picture of a position. */
export const MiniBoard = memo(function MiniBoard({ fen, lastMove, flipped = false }: { fen: string; lastMove?: string; flipped?: boolean }) {
  return <div className="mini-board cg-wrap" aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawing(fen, lastMove, flipped) }} />;
});

/** The remaining time of one side. The one that is running counts down by itself. */
export function SideClock({ board, side }: { board: Board; side: 'white' | 'black' }) {
  const toMove = (board.fen.split(' ')[1] === 'w') === (side === 'white');
  const running = stateOf(board) === 'live' && toMove;
  const now = useNow(1000, running && board.movedAt !== undefined);
  const left = clockOf(board, side, Math.max(now, board.movedAt ?? 0));
  // Without the game's own time control here, a minute is little in both rapid and blitz.
  const low = running && left !== undefined && left < lowClock(900);
  if (left === undefined) return null;
  return <span className={`side-clock ${running ? 'running' : ''} ${low ? 'low' : ''}`}>{formatClock(left)}</span>;
}

export const asPlayer = (p: BoardSide): Player | undefined =>
  p.fideId ? (rosterPlayer(p.fideId) ?? { id: p.fideId, name: p.name, title: p.title, fed: p.fed, women: false }) : undefined;

/** The star next to a name. */
export function Star({ player, where }: { player: Player | undefined; where: 'list' | 'board' | 'card' }) {
  const t = useT();
  const on = useFavourites(s => !!player && s.players.some(p => p.id === player.id));
  const toggle = useFavourites(s => s.toggle);
  if (!player) return null;
  const label = (on ? t.starRemove : t.starAdd).replace('{name}', displayName({ name: player.name, fideId: player.id }));
  return (
    <button type="button" className={`star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label} title={label} onClick={() => toggle(player, where)}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M12 3.6l2.6 5.3 5.8.8-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800L3.600 9.700l5.800-.8z" />
      </svg>
    </button>
  );
}

const POINTS = { 0: '0', 0.5: '½', 1: '1' } as const;

function SideRow({ board, side, big, held, starred, scores }: { board: Board; scores?: RoundScores; side: 'white' | 'black'; big: boolean; held: boolean; starred: boolean }) {
  const p = board[side];
  const points = held ? undefined : pointsOf(board, side);
  return (
    <div className={`side-row ${big ? 'focus' : ''} ${points === 1 ? 'won' : ''}`}>
      <span className="flag" aria-hidden="true">
        {fedFlag(p.fed)}
      </span>
      <PlayerLink board={board} side={side} scores={scores} />
      {starred && <Star player={asPlayer(p)} where="card" />}
      {points !== undefined ? <b className="side-points">{POINTS[points]}</b> : !held && stateOf(board) === 'live' && <SideClock board={board} side={side} />}
    </div>
  );
}

/** How the board stands, for a card or a chip: the engine's view of it where there is one. */
export const useBoardScore = (board: Board, held: boolean) => {
  useScoresVersion();
  const engineOn = useStore(s => s.settings.engine);
  return held || !engineOn || stateOf(board) !== 'live' ? undefined : scoreOf(board.fen);
};

/**
 * One board of a round: both players with their clocks, and the position between them. The whole card opens the game;
 * the player names and stars are separate buttons.
 */
interface CardProps {
  board: Board;
  focus?: string;
  round: string;
  scores?: RoundScores;
  onOpen: (board: Board, focus?: string) => void;
}

/** Focused cards can come from different competitions. Round lists already supply their shared scores. */
export function FocusedCard(props: CardProps) {
  const scores = useBoardScores(props.board);
  return <BoardCard {...props} scores={scores} />;
}

export const BoardCard = memo(function BoardCard({ board, focus, round, scores, onOpen }: CardProps) {
  const t = useT();
  const open = useStore(s => s.gameId === board.id);
  const held = useStore(s => isHeldBack(board.id, s));
  const score = useBoardScore(board, held);
  const near: 'white' | 'black' = focus !== undefined && board.black.fideId === focus ? 'black' : 'white';
  const far = near === 'white' ? 'black' : 'white';
  const state = stateOf(board);
  const names = `${displayName(board.white)} – ${displayName(board.black)}`;
  const share = 50 + 50 * winningChances(score);
  return (
    <article className={`board-card ${open ? 'open' : ''} ${held ? 'held' : state}`}>
      <button type="button" className="card-open" aria-label={`${t.openBoardOf.replace('{names}', names)}, ${pairingName(round, board, t)}`} aria-current={open ? 'true' : undefined} onClick={() => onOpen(board, focus)} />
      <div className="card-meta">
        <PairingLabel board={board} round={round} />
        {open ? (
          <b className="on-board">{t.onBoardNow}</b>
        ) : held ? (
          <span>{t.heldBack}</span>
        ) : focus !== undefined ? null : state === 'live' ? (
          <span className="live-dot">{t.liveShort}</span>
        ) : state === 'ahead' ? (
          <span>{t.notBegun}</span>
        ) : null}
        {/* a card about one player has their star only, up here; otherwise either of the two may be the one to follow */}
        {focus !== undefined && <Star player={asPlayer(board[near])} where="card" />}
      </div>
      <SideRow board={board} scores={scores} side={far} big={false} held={held} starred={focus === undefined} />
      <div className="card-board">
        <MiniBoard fen={held ? '8/8/8/8/8/8/8/8 w - - 0 1' : board.fen} lastMove={held ? undefined : board.lastMove} flipped={near === 'black'} />
        {score && (
          <span className="card-eval" aria-hidden="true">
            <i style={{ height: `${near === 'white' ? share : 100 - share}%` }} className={near} />
          </span>
        )}
      </div>
      <SideRow board={board} scores={scores} side={near} big={focus !== undefined} held={held} starred={focus === undefined} />
    </article>
  );
});

/** The same board as one line of a list, White on the left as in a pairing sheet. */
export const BoardLine = memo(function BoardLine({ board, round, onOpen, scores }: CardProps) {
  const t = useT();
  const open = useStore(s => s.gameId === board.id);
  const held = useStore(s => isHeldBack(board.id, s));
  const state = stateOf(board);
  const names = `${displayName(board.white)} – ${displayName(board.black)}`;
  const result = board.result === '1/2-1/2' ? '½–½' : board.result.replace('-', '–');
  const side = (which: 'white' | 'black') => (
    <span className={`line-side ${which}`}>
      <span className="flag" aria-hidden="true">
        {fedFlag(board[which].fed)}
      </span>
      <PlayerLink board={board} side={which} scores={scores} />
      {!scores && !!board[which].rating && <span className="rating">{board[which].rating}</span>}
      <Star player={asPlayer(board[which])} where="card" />
    </span>
  );
  return (
    <article className={`board-line ${open ? 'open' : ''} ${held ? 'held' : state}`}>
      <button type="button" className="card-open" aria-label={`${t.openBoardOf.replace('{names}', names)}, ${pairingName(round, board, t)}`} aria-current={open ? 'true' : undefined} onClick={() => onOpen(board)} />
      <span className="line-no"><PairingLabel round={round} board={board} /></span>
      {side('white')}
      <span className="line-mid">
        {held ? (
          <span className="muted">{t.heldBack}</span>
        ) : state === 'over' ? (
          <b>{result}</b>
        ) : state === 'live' ? (
          <>
            <SideClock board={board} side="white" />
            <SideClock board={board} side="black" />
          </>
        ) : (
          <span className="muted">–</span>
        )}
      </span>
      {side('black')}
    </article>
  );
});
