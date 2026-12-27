import { useNow, useT } from '../hooks';
import { lowClock } from '../lib/clock';
import { displayName, fedFlag, formatClock, PIECE_ROLES } from '../lib/format';
import type { GameData, PlayerInfo } from '../lib/pgn';
import { clocksAt, useStore } from '../store';
import { IS_MATCH, KNOWN_PLAYERS } from '../config';
import { BoardPlayer } from './PlayerLink';

// Chessground styles native <piece> elements. As in MiniBoard, the markup only
// contains our own constants. No player, game or feed text goes into the HTML.
const icons = new Map(Object.entries(PIECE_ROLES).map(([key, role]) => [key, {
  white: `<piece class="${role} white"></piece>`,
  black: `<piece class="${role} black"></piece>`,
}]));

interface Props {
  game: GameData;
  color: 'white' | 'black';
  player: PlayerInfo;
  shown: number;
  atLiveEdge: boolean;
  captured: string[];
  /** Material lead in pawns for this player (0 or negative hides it). */
  lead: number;
}

export function PlayerBar({ game, color, player, shown, atLiveEdge, captured, lead }: Props) {
  const t = useT();
  const taken = color === 'white' ? 'black' : 'white';
  const resultVisible = useStore(s => s.resultVisible);
  const delaySec = useStore(s => s.settings.delaySec);
  const fedFromFeed = useStore(s => (player.fideId ? s.feds[player.fideId] : undefined));
  const fed = fedFromFeed ?? (player.fideId ? KNOWN_PLAYERS[player.fideId]?.fed : undefined);

  const paused = useStore(s => s.paused);
  const ticking = atLiveEdge && !resultVisible && !paused && shown > 0;
  useNow(250, ticking);
  const clocks = clocksAt(game, shown, ticking, delaySec);
  const seconds = clocks[color];
  const running = clocks.running === color;
  // how long this player has been on the move, counting up: only beside the clock that is running
  const thinking = running ? clocks.thinking : undefined;
  const low = seconds !== undefined && seconds < lowClock(game.initialClock);

  let outcome = '';
  if (resultVisible && atLiveEdge) {
    if (game.result === '1/2-1/2') outcome = '½';
    else if ((game.result === '1-0') === (color === 'white')) outcome = '1';
    else outcome = '0';
  }

  return (
    <div className={`player-bar player-${color} ${running ? 'is-running' : ''} ${thinking !== undefined ? 'has-thinking' : ''}`}>
      <div className="avatar" aria-hidden="true">
        {fedFlag(fed) || <span>{displayName(player).charAt(0)}</span>}
      </div>
      <div className="player-meta">
        <div className="player-name">
          {player.title && <span className="title-badge">{player.title}</span>}
          {IS_MATCH ? <>
            <span className="name">{displayName(player)}</span>
            {player.rating && <span className="rating">{player.rating}</span>}
          </> : <BoardPlayer gameId={game.id} side={color} fallback={displayName(player)} rating={player.rating} />}
        </div>
        <div className="captured" aria-hidden="true">
          <span className="pieces cg-wrap" dangerouslySetInnerHTML={{ __html: captured.map(r => icons.get(r)?.[taken]).join('') }} />
          {lead > 0 && <span className="lead">+{lead}</span>}
        </div>
      </div>
      {outcome && <div className={`outcome outcome-${outcome === '1' ? 'win' : outcome === '0' ? 'loss' : 'draw'}`}>{outcome}</div>}
      {thinking !== undefined && (
        <div className="thinking" title={t.thinkingOnMove}>
          {/* the time alone is shown; what it is, is said to a screen reader and in the tooltip */}
          <span className="thinking-label visually-hidden">{t.thinkingNow}</span>
          <span className="thinking-time">{formatClock(thinking)}</span>
        </div>
      )}
      <div className={`clock ${running ? 'running' : ''} ${low ? 'low' : ''} clock-${color}`}>
        <span className="clock-icon" aria-hidden="true" />
        {formatClock(seconds)}
      </div>
    </div>
  );
}
