import { eventTimeZone, useProgramme } from '../useProgramme';
import { pairingName, PairingLabel, roundName, sectionName, SectionPicker } from './SectionPicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_FAVOURITES, useFavourites } from '../favourites';
import { currentRounds, boardsOf, isTurkish, seatOf, shownRound, showResults, showRound, turkishPlayers, useEvent, type CurrentRound, type Seat } from '../eventStore';
import { useActiveInView, useIsMobile, useNow, useT } from '../hooks';
import { track } from '../lib/analytics';
import { pointsOf, roundsOf, sideOf, stateOf, type Board, type EventRound } from '../lib/event';
import { displayName, fedFlag, formatEval, shortName } from '../lib/format';
import { fold, ratingOf, ROSTER, searchPlayers, type Player } from '../lib/players';
import { isHeldBack, useStore, type OpenedBy } from '../store';
import { useRoundScores } from './PlayerLink';
import { BoardCard, BoardLine, FocusedCard, MiniBoard, Star, useBoardScore, SideClock } from './BoardCard';

const nameOf = (p: Player) => ({ name: p.name, fideId: p.id });

export const whenText = (lang: 'tr' | 'en', at: number): string =>
  new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { timeZone: eventTimeZone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(at);

/** Opens a board and shows it: the way from every list back to the big board. */
export const goTo = (board: Board, focus?: string, how: OpenedBy = 'manual') => {
  useEvent.getState().open(board, how, focus);
  useStore.getState().setView('live');
};

/** The current rounds, worked out again only when the lists change or a minute passes. */
export const useCurrent = (): CurrentRound[] => {
  const sections = useEvent(s => s.sections);
  const tours = useEvent(s => s.tours);
  const minute = Math.floor(useNow(20_000) / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => currentRounds({ sections, tours }), [sections, tours, minute]);
};

// ---------- the list of games ----------

const hasPlayer = (b: Board, query: string): boolean => {
  const found = searchPlayers(query, [b.white, b.black].map((p, i) => ({ id: p.fideId ?? `?${i}`, name: p.name, fed: p.fed, women: false })));
  return found.length > 0;
};

/** `found` is how much is left in the list below. */
export function SearchField({ value, onChange, where, found }: { value: string; onChange: (v: string) => void; where: 'games' | 'favourites' | 'standings'; found: number }) {
  const t = useT();
  const id = `${where}-search`;
  // Counted once the typing has come to rest: that someone searched and how much was found, never what was typed.
  const latest = useRef(found);
  useEffect(() => {
    latest.current = found;
  });
  const typed = value.trim();
  useEffect(() => {
    if (typed.length < 2) return;
    const timer = window.setTimeout(() => track('player_search', { where, found: latest.current }), 1500);
    return () => window.clearTimeout(timer);
  }, [typed, where]);
  return (
    <div className="search">
      <label className="visually-hidden" htmlFor={id}>
        {where === 'games' ? t.searchPairings : t.searchPlayer}
      </label>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
        <circle cx="10.500" cy="10.500" r="6.500" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M15.500 15.500L20.500 20.500" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input id={id} type="search" value={value} placeholder={where === 'games' ? t.searchPairings : t.searchPlaceholder} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={e => onChange(e.target.value)} />
      {value && (
        <button type="button" className="search-clear" aria-label={t.clearSearch} onClick={() => onChange('')}>
          ×
        </button>
      )}
    </div>
  );
}

export function GamesView() {
  const t = useT();
  const lang = useStore(s => s.settings.lang);
  const chosen = useStore(s => s.settings.gamesAsList);
  const isMobile = useIsMobile();
  const asList = chosen ?? isMobile;
  const setSetting = useStore(s => s.setSetting);
  const { sections, tours, boards, sectionId, roundN, pickRound } = useEvent();
  const now = useNow(20_000);
  const [query, setQuery] = useState('');
  const [onlyLive, setOnlyLive] = useState(false);
  const { startOf } = useProgramme();
  const shown = shownRound({ sections, tours, sectionId, roundN }, now);
  const scores = useRoundScores(shown?.section, shown?.round.parts[0]?.roundId);
  const strip = useActiveInView<HTMLDivElement>(`${shown?.section.id}:${shown?.round.n}`);
  if (!shown) return null;
  const { section, rounds, round } = shown;

  const roundTime = (r: EventRound) => {
    const at = startOf(r);
    return at ? whenText(lang, at) + (eventTimeZone ? ' · ' + t.localTime : '') : undefined;
  };
  const scheduled = roundTime(round);
  const all = boardsOf(round, boards);
  const finished = all.some(b => isHeldBack(b.id, useStore.getState())) ? 0 : all.filter(b => stateOf(b) === 'over').length;
  const table = /^(?:(?:board|masa|#)\s*)?(\d+)(?:\.?\s*masa)?$/i.exec(query.trim());
  const list = all.filter(b => (!onlyLive || stateOf(b) === 'live') &&
    (table ? b.no === Number(table[1]) : !query.trim() || hasPlayer(b, query)));
  const label = roundName(section, round, t);

  return (
    <section className="list-view" aria-label={t.navGames}>
      <div className="list-head">
        <div className="list-bar">
          <SectionPicker section={section} />
          <SearchField where="games" found={list.length} value={query} onChange={setQuery} />
          <button type="button" className={`chip ${onlyLive ? 'active' : ''}`} aria-pressed={onlyLive} onClick={() => setOnlyLive(v => !v)}>
            {t.onlyLive}
          </button>
          <div className="seg layout-pick" role="group" aria-label={t.showAs}>
            <button className={!asList ? 'active' : ''} aria-pressed={!asList} onClick={() => setSetting('gamesAsList', false)}>
              {t.asBoards}
            </button>
            <button className={asList ? 'active' : ''} aria-pressed={asList} onClick={() => setSetting('gamesAsList', true)}>
              {t.asList}
            </button>
          </div>
        </div>
        <div className="round-strip" ref={strip} role="group" aria-label={t.rounds}>
          {rounds.map(r => (
            <button
              key={r.n}
              type="button"
              className={`round-btn ${r.n === round.n ? 'active' : ''} ${r.ongoing ? 'live' : ''} ${r.finished ? 'done' : ''}`}
              aria-pressed={r.n === round.n}
              aria-label={`${roundName(section, r, t)}${r.ongoing ? `, ${t.roundLive}` : ''}`}
              title={roundTime(r)}
              onClick={() => {
                pickRound(r.n);
                track('round_select', { section: section.id, game_no: r.n });
              }}
            >
              {/^round\s*\d+$/i.test(r.name) ? r.n : r.name}
            </button>
          ))}
        </div>
        <h2 className="list-title">
          {sectionName(section, t)} <span>{label}</span>
          {round.ongoing ? (
            <span className="live-dot">{t.roundLive}</span>
          ) : (
            !round.finished && scheduled && <span className="muted">{eventTimeZone ? scheduled : t.roundStarts.replace('{when}', scheduled)}</span>
          )}
        </h2>
        <div className="round-summary">
          {finished > 0 && <span>{t.finishedBoards.replace('{n}', String(finished))}</span>}
          <button type="button" className="text-action" onClick={() => showResults(undefined, section.id)}>{t.navStandings}</button>
          <button type="button" className="text-action" onClick={() => useStore.getState().setView('schedule')}>{t.schedule}</button>
        </div>
      </div>
      {list.length ? (
        asList ? (
          <div className="board-list">
            {list.map(b => (
              <BoardLine key={b.id} board={b} round={label} scores={scores} onOpen={goTo} />
            ))}
          </div>
        ) : (
          <div className="board-grid">
            {list.map(b => (
              <BoardCard key={b.id} board={b} round={label} scores={scores} onOpen={goTo} />
            ))}
          </div>
        )
      ) : (
        <p className="empty">{!round.parts.every(p => boards[p.roundId]) ? t.loading : !all.length ? t.noPairings : query.trim() ? t.noGameFound : t.noneLive}</p>
      )}
    </section>
  );
}

// ---------- the games of chosen players ----------

interface Followed {
  player: Player;
  seat?: Seat;
}

const ORDER = { live: 0, ahead: 1, over: 2 } as const;

const useFollowed = (players: Player[], current: CurrentRound[], boards: Record<string, Board[]>): Followed[] =>
  useMemo(() => players.map(player => ({ player, seat: seatOf(player.id, current, boards) })), [players, current, boards]);

/** The games of a list of players: those being played first, then those about to start, then those that are over. */
function PlayerGames({ followed }: { followed: Followed[] }) {
  const t = useT();
  const seen = new Set<string>();
  const seated = followed
    .filter((x): x is Required<Followed> => !!x.seat && !seen.has(x.seat.board.id) && !!seen.add(x.seat.board.id))
    .sort((a, b) => ORDER[stateOf(a.seat.board)] - ORDER[stateOf(b.seat.board)]);
  const groups = [
    { title: t.playingNow, list: seated.filter(x => stateOf(x.seat.board) === 'live') },
    { title: t.startingNext, list: seated.filter(x => stateOf(x.seat.board) === 'ahead') },
    { title: t.playedThisRound, list: seated.filter(x => stateOf(x.seat.board) === 'over') },
  ];
  return (
    <>
      {groups.map(
        g =>
          g.list.length > 0 && (
            <div key={g.title} className="list-group">
              <h3>
                {g.title} <span className="count">{g.list.length}</span>
              </h3>
              <div className="board-grid">
                {g.list.map(({ player, seat }) => {
                  return (
                    <div key={seat.board.id} className="followed-game">
                    <FocusedCard
                      board={seat.board}
                      focus={player.id}
                      round={roundName(seat.section, seat.round, t)}
                      onOpen={goTo}
                    />
                    <button type="button" className="text-action history-action"
                      aria-label={t.playerResults.replace('{name}', displayName(nameOf(player)))}
                      onClick={() => showResults(player, seat.section.id)}>{t.resultsTitle} <span aria-hidden="true">→</span></button>
                    </div>
                  );
                })}
              </div>
            </div>
          ),
      )}
    </>
  );
}

/** One player in a list: star, flag, name, rating, and the way to their game when they have one. */
function PlayerRow({ player, seat, note }: { player: Player; seat?: Seat; note?: string }) {
  const t = useT();
  const name = displayName(nameOf(player));
  return (
    <li className="player-row">
      <Star player={player} where="list" />
      <span className="flag" aria-hidden="true">
        {fedFlag(player.fed)}
      </span>
      <button type="button" className="player-row-name result-link"
        aria-label={t.playerResults.replace('{name}', name)}
        onClick={() => showResults(player, seat?.section.id ?? currentRounds(useEvent.getState()).find(c => c.section.women === player.women)?.section.id)}>
        {player.title && <span className="title-badge">{player.title}</span>}
        <span className="name">{name}</span>
      </button>
      {ratingOf(player) > 0 && <span className="rating">{ratingOf(player)}</span>}
      {seat ? (
        <button type="button" className="btn small-btn player-seat" onClick={() => goTo(seat.board, player.id)}
          aria-label={`${t.openBoardOf.replace('{names}', name)}, ${pairingName(roundName(seat.section, seat.round, t), seat.board, t)}`}>
          <PairingLabel round={roundName(seat.section, seat.round, t)} board={seat.board} />
        </button>
      ) : (
        note && <span className="muted small">{note}</span>
      )}
    </li>
  );
}

/** Players without a board this round: named, with their star, so nobody seems to be missing. */
function Unseated({ followed, current }: { followed: Followed[]; current: CurrentRound[] }) {
  const t = useT();
  const boards = useEvent(s => s.boards);
  const without = followed.filter(x => !x.seat);
  if (!without.length) return null;
  // Before the pairings nobody has a board yet, and it is not said of every single one.
  const waiting = (p: Player) => current.some(c => c.section.women === p.women && !boardsOf(c.round, boards).length);
  return (
    <div className="list-group">
      <ul className="player-list">
        {without.map(x => (
          <PlayerRow key={x.player.id} player={x.player} note={waiting(x.player) ? undefined : t.notSeated} />
        ))}
      </ul>
    </div>
  );
}

export function TurkishView() {
  const t = useT();
  const extra = useEvent(s => s.extra);
  const boards = useEvent(s => s.boards);
  const current = useCurrent();
  const players = useMemo(() => turkishPlayers(extra), [extra]);
  const followed = useFollowed(players, current, boards);
  return (
    <section className="list-view" aria-label={t.navTurkish}>
      <div className="list-head">
        <h2 className="list-title">
          {t.navTurkish} <span className="count">{players.length}</span>
        </h2>
        <BeforeEventNote />
      </div>
      <PlayerGames followed={followed} />
      <Unseated followed={followed} current={current} />
    </section>
  );
}

const PAGE = 40;
type Filter = 'all' | 'open' | 'women' | 'tur';

function Finder({ current }: { current: CurrentRound[] }) {
  const t = useT();
  const extra = useEvent(s => s.extra);
  const boards = useEvent(s => s.boards);
  const full = useFavourites(s => s.full);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const everyone = useMemo(() => [...ROSTER, ...Object.values(extra)], [extra]);
  const found = useMemo(() => {
    const some = everyone.filter(p => filter === 'all' || (filter === 'tur' ? isTurkish(p.fed) : p.women === (filter === 'women')));
    return fold(query) ? searchPlayers(query, some) : some;
  }, [everyone, query, filter]);
  const FILTERS: [Filter, string][] = [
    ['all', t.filterAll],
    ['open', t.sectionOpen],
    ['women', t.sectionWomen],
    ['tur', t.navTurkish],
  ];
  return (
    <div className="list-group finder">
      <h3>{t.findPlayers}</h3>
      <div className="list-bar">
        <SearchField where="favourites" found={found.length} value={query} onChange={setQuery} />
        <div className="seg" role="group" aria-label={t.findPlayers}>
          {FILTERS.map(([id, label]) => (
            <button key={id} className={filter === id ? 'active' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className={full ? 'notice small' : 'visually-hidden'} role="status">
        {full ? t.favouritesFull.replace('{max}', String(MAX_FAVOURITES)) : ''}
      </p>
      {found.length ? (
        <ul className="player-list">
          {found.slice(0, PAGE).map(p => (
            <PlayerRow key={p.id} player={p} seat={seatOf(p.id, current, boards)} />
          ))}
        </ul>
      ) : (
        <p className="empty">{t.noPlayerFound}</p>
      )}
      {found.length > PAGE && <p className="muted small">{t.morePlayers.replace('{n}', String(found.length - PAGE))}</p>}
    </div>
  );
}

export function FavouritesView() {
  const t = useT();
  const boards = useEvent(s => s.boards);
  const players = useFavourites(s => s.players);
  const alerts = useStore(s => s.settings.alerts);
  const setSetting = useStore(s => s.setSetting);
  const current = useCurrent();
  const followed = useFollowed(players, current, boards);
  return (
    <section className="list-view" aria-label={t.navFavourites}>
      <div className="list-head">
        <h2 className="list-title">
          {t.yourFavourites} <span className="count">{t.favouritesOf.replace('{n}', String(players.length)).replace('{max}', String(MAX_FAVOURITES))}</span>
        </h2>
        {players.length > 0 && (
          <div className="list-bar">
            <button type="button" className={`chip ${alerts ? 'active' : ''}`} aria-pressed={alerts} title={t.alertsHelp} onClick={() => setSetting('alerts', !alerts)}>
              {alerts ? t.alertsOn : t.alertsOff}
            </button>
          </div>
        )}
        {players.length ? <BeforeEventNote /> : <p className="muted">{t.noFavourites.replace('{max}', String(MAX_FAVOURITES))}</p>}
      </div>
      <PlayerGames followed={followed} />
      <Unseated followed={followed} current={current} />
      <Finder current={current} />
    </section>
  );
}

// ---------- before the first round ----------

/** When the first round of the event starts, while nothing has been played yet. */
export const useFirstStart = (): number | undefined => {
  const current = useCurrent();
  const now = useNow(1000);
  const { startOf } = useProgramme();
  const rounds = current.flatMap(c => c.rounds);
  if (!rounds.length || rounds.some(r => r.ongoing || r.finished)) return undefined;
  const first = Math.min(...rounds.map(r => startOf(r) ?? Infinity));
  return Number.isFinite(first) && first > now ? first : undefined;
};

function BeforeEventNote() {
  const t = useT();
  const lang = useStore(s => s.settings.lang);
  const first = useFirstStart();
  return first ? <p className="muted">{t.beforeFirst.replace('{when}', whenText(lang, first))}</p> : null;
}

/** In place of the board while there is no game to show yet. */
export function NoBoardYet() {
  const t = useT();
  const first = useFirstStart();
  const ready = useEvent(s => s.ready);
  const setView = useStore(s => s.setView);
  if (!ready) return null;
  return (
    <div className="before-event">
      <MiniBoard fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" />
      {first ? <BeforeEventNote /> : <p className="muted">{t.noPairings}</p>}
      <p className="muted">{t.beforeFirstHelp}</p>
      <div className="before-actions">
        <button type="button" className="btn" onClick={() => setView('favourites')}>
          {t.chooseFavourites}
        </button>
        <button type="button" className="btn ghost" onClick={() => setView('turkish')}>
          {t.seeTurkish}
        </button>
      </div>
    </div>
  );
}

// ---------- going back and forth ----------

const QUICK_MAX = 16;

function QuickChip({ board, round, focus }: { board: Board; round: string; focus: string | undefined }) {
  const t = useT();
  const open = useStore(s => s.gameId === board.id);
  const held = useStore(s => isHeldBack(board.id, s));
  const score = useBoardScore(board, held);
  const side = sideOf(board, focus) ?? 'white';
  const other = side === 'white' ? 'black' : 'white';
  const state = stateOf(board);
  const points = held ? undefined : pointsOf(board, side);
  // From the followed player's side: plus is good for them.
  const forThem = score && side === 'black' ? { cp: score.cp === undefined ? undefined : -score.cp, mate: score.mate === undefined ? undefined : -score.mate } : score;
  const value = forThem?.mate !== undefined ? Math.sign(forThem.mate) * 1000 : (forThem?.cp ?? 0);
  return (
    <button
      type="button"
      className={`quick ${open ? 'active' : ''} ${held ? '' : state}`}
      aria-current={open ? 'true' : undefined}
      aria-label={[t.openBoardOf.replace('{names}', `${displayName(board[side])} – ${displayName(board[other])}`), pairingName(round, board, t)].join(', ')}
      onClick={() => goTo(board, focus, 'quick')}
    >
      <PairingLabel board={board} round={round} />
      <i className={`dot ${side}`} aria-hidden="true" />
      <span className="quick-names">
        <b>{shortName(board[side])}</b>
        <span>{shortName(board[other])}</span>
      </span>
      {points !== undefined ? (
        <span className={`quick-end p${points * 2}`}>{points === 0.5 ? '½' : points}</span>
      ) : (
        !held &&
        state === 'live' && (
          <span className="quick-end">
            {forThem ? <span className={`quick-eval ${value > 60 ? 'good' : value < -60 ? 'bad' : ''}`}>{formatEval(forThem)}</span> : null}
            <SideClock board={board} side={side} />
          </span>
        )
      )}
    </button>
  );
}

/** The games to go back and forth between: the favourites', else the Turkish players', else the first boards. */
export function QuickBar() {
  const t = useT();
  const boards = useEvent(s => s.boards);
  const extra = useEvent(s => s.extra);
  const stars = useFavourites(s => s.players);
  const setView = useStore(s => s.setView);
  const current = useCurrent();
  const chips = useMemo(() => {
    const seen = new Set<string>();
    const of = (players: Player[]) =>
      players.flatMap(p => {
        const seat = seatOf(p.id, current, boards);
        if (!seat || seen.has(seat.board.id)) return [];
        seen.add(seat.board.id);
        return [{ board: seat.board, focus: p.id, round: roundName(seat.section, seat.round, t) }];
      });
    if (stars.length) return of(stars).slice(0, QUICK_MAX);
    const turkish = of(turkishPlayers(extra));
    const top = turkish.length ? turkish : current.slice(0, 1).flatMap(c => boardsOf(c.round, boards).map(board => ({ board, focus: board.white.fideId, round: roundName(c.section, c.round, t) })));
    return top.slice(0, QUICK_MAX);
  }, [stars, extra, current, boards, t]);
  const ready = useEvent(s => s.ready);
  const openId = useStore(s => s.gameId);
  const row = useActiveInView<HTMLDivElement>(`${openId}:${chips.length}`);
  // Before the first pairings there is nothing to go back and forth between.
  if (ready && !chips.length) return null;
  return (
    <nav className="quickbar" aria-label={t.quickSwitch}>
      <div className="quick-row" ref={row}>
        {chips.map(c => (
          <QuickChip key={c.board.id} {...c} />
        ))}
        {!stars.length && (
          <button type="button" className="quick add" onClick={() => setView('favourites')}>
            ☆ {t.addFavourites}
          </button>
        )}
      </div>
    </nav>
  );
}

// A replay may be from another round or competition than either the live games or the picker.
function useOpenPairing() {
  const gameId = useStore(s => s.gameId);
  const roundId = useStore(s => s.roundId);
  const board = useEvent(s => roundId ? s.boards[roundId]?.find(b => b.id === gameId) : undefined);
  const section = useEvent(s => board && s.sections.find(c => c.parts.some(p => p.tourId === board.tourId)));
  const tours = useEvent(s => s.tours);
  const round = useMemo(() => roundsOf(section, tours).find(r => r.parts.some(p => p.roundId === roundId)),
    [section, tours, roundId]);
  return board && section && round ? { board, section, round } : undefined;
}

/** A shortcut from the position being watched to that round's full pairing sheet. */
export function BoardPairing() {
  const t = useT();
  const seat = useOpenPairing();
  if (!seat) return null;
  const { section, round, board } = seat;
  const label = roundName(section, round, t);
  const title = [sectionName(section, t), pairingName(label, board, t), t.roundPairings].join(', ');
  return (
    <button type="button" className="board-pairing" title={title} aria-label={title} onClick={() => showRound(section, round)}>
      <PairingLabel round={label} board={board} />
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="m4 2 4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** Under the video while a list is open: the game on the board, and the way back to it. */
export function OpenGame() {
  const t = useT();
  const setView = useStore(s => s.setView);
  const seat = useOpenPairing();
  if (!seat) return null;
  const { board, section, round } = seat;
  const label = roundName(section, round, t);
  return (
    <div className="open-game">
      <FocusedCard board={board} focus={useEvent.getState().anchor} round={label} onOpen={() => setView('live')} />
      <button type="button" className="btn" onClick={() => setView('live')}>
        <span className="open-names">
          {shortName(board.white)} – {shortName(board.black)}
          <small>{pairingName(label, board, t)}</small>
        </span>{' '}
        <span className="open-back">{t.backToBoard}</span>
      </button>
    </div>
  );
}
