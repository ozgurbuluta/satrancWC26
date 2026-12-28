import { useEffect, useMemo, useRef, useState } from 'react';
import { EVENT_TOUR_ID, TOUR_ID } from '../config';
import { showResults, showRound, shownRound, useEvent, type EventState } from '../eventStore';
import { MAX_FAVOURITES, useFavourites } from '../favourites';
import { useNow, useT } from '../hooks';
import type { Strings } from '../i18n';
import { currentRound, roundsOf, stateOf, type EventRound, type Section } from '../lib/event';
import { displayName, fedFlag, formatPoints } from '../lib/format';
import { ROSTER, searchPlayers, type Player } from '../lib/players';
import { istanbulDay, type Slot } from '../lib/programme';
import { officialEvent, usePublished } from '../usePublished';
import { useProgramme } from '../useProgramme';
import { gameRating } from '../lib/roundScores';
import { standings, type Entry, type Published } from '../lib/standings';
import { isHeldBack, useStore } from '../store';
import { Star } from './BoardCard';
import { goTo, SearchField } from './EventViews';
import { boardName, pairingName, roundName, sectionName, SectionPicker } from './SectionPicker';

const istanbul = TOUR_ID === EVENT_TOUR_ID;
const nameOf = (p: Player) => displayName({ name: p.name, fideId: p.id });
const trustedId = (p: Player) => /^\d+$/.test(p.id);
const officialURL = (section: Section, seed?: number) => {
  const event = istanbul && officialEvent[section.id];
  return event ? 'https://s2.chess-results.com/tnr' + event + '.aspx?lan=1&' + (seed ? 'art=9&snr=' + seed : 'art=1') : undefined;
};

const format = (lang: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { timeZone: 'Europe/Istanbul', ...opts });
const clock = format('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const roundLabel = (slot: Slot, t: Strings) => {
  if (slot.stage === 'playoff') return t.playoffLabel;
  if (slot.stage === 'semi') return t.semisLabel;
  if (slot.stage === 'title') return t.titleLabel;
  return slot.round && slot.section ? roundName(slot.section, slot.round, t) : t.roundNo.replace('{n}', String(slot.n));
};

function Pairings({ slot, now, at }: { slot?: Slot; now: number; at: number }) {
  const t = useT();
  if (!slot) return <span className="slot-blank">—</span>;
  const { section, round } = slot;
  const status = round?.finished ? t.finished : round?.ongoing ? t.liveShort : at > now ? t.upcomingGame : t.awaitDraw;
  const label = roundLabel(slot, t);
  const content = <><b>{label}</b><span className={round?.ongoing ? 'live-dot' : ''}>{status}</span></>;
  if (!section || !round) return <div className="pairing">{content}</div>;
  return (
    <button className="pairing" type="button" aria-label={[sectionName(section, t), label, status, t.viewGames].join(', ')}
      onClick={() => showRound(section, round)}>{content}<i aria-hidden="true">›</i></button>
  );
}

export function ScheduleView() {
  const t = useT();
  const lang = useStore(s => s.settings.lang);
  const failed = useEvent(s => s.failed);
  const { rows } = useProgramme();
  const now = useNow(15_000);
  const [choice, choose] = useState('');
  const days = [...new Set(rows.map(r => istanbulDay(r.at)))];
  const date = choice || days.find(d => d >= istanbulDay(now)) || days.at(-1);
  const stamp = format(lang, { day: 'numeric', month: 'short' });
  const dayName = format(lang, { weekday: 'short' });
  const today = rows.filter(r => istanbulDay(r.at) === date);
  const phases = { rapid: t.phaseRapid, blitz: t.phaseBlitz, final: t.knockout, other: t.rounds };
  return (
    <section className="list-view tour-view" aria-label={t.schedule}>
      <div className="tour-line">
        <h2 className="list-title">{t.schedule} <span>{t.localTime}</span></h2>
        {istanbul && <a className="tour-source" href="https://worldrapidandblitz.fide.com/schedule" target="_blank" rel="noreferrer">{t.programLink} ↗</a>}
      </div>
      <div className="date-row" role="group" aria-label={t.datePick}>
        {days.map(d => <button type="button" key={d} aria-pressed={date === d} onClick={() => choose(d)}>
          <b>{stamp.format(Date.parse(d))}</b><span>{dayName.format(Date.parse(d))}</span>
        </button>)}
      </div>
      {!today.length && <p className="empty">{failed ? t.loadError : t.loading}</p>}
      {[...new Set(today.map(r => r.phase))].map(phase => (
        <div className="tour-table programme" key={phase}>
          <div className="schedule-row tour-label"><span>{phases[phase]}</span><span>{t.sectionOpen}</span><span>{t.sectionWomen}</span></div>
          {today.filter(r => r.phase === phase).map((r, i) => (
            <div key={r.at + '-' + i} className={'schedule-row' + (r.open?.round?.ongoing || r.women?.round?.ongoing ? ' now' : '')}>
              <time dateTime={new Date(r.at).toISOString()}>{clock.format(r.at)}</time>
              <Pairings slot={r.open} now={now} at={r.at} />
              <Pairings slot={r.women} now={now} at={r.at} />
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

type Profile = NonNullable<EventState['profile']>;
const closeProfile = () => useEvent.setState({ profile: undefined });

/** Keep the live position, timers, video and the caller's list mounted while inspecting a player. */
export function ProfileDialog() {
  const profile = useEvent(s => s.profile);
  const section = useEvent(s => s.sections.find(x => x.id === profile?.sectionId));
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    const el = ref.current;
    if (!el || !profile || !section) return;
    if (el.showModal) el.showModal();
    else el.setAttribute('open', '');
    return () => { if (el.open) el.close?.(); };
  }, [profile, section]);
  if (!profile || !section) return null;
  return (
    <dialog ref={ref} className="player-dialog" aria-label={t.playerResults.replace('{name}', nameOf(profile.player))}
      onCancel={e => { e.preventDefault(); closeProfile(); }}
      onClick={e => { if (e.target === e.currentTarget) closeProfile(); }}>
      <div className="profile-body">
        <div className="profile-top">
          <span>{sectionName(section, t)}</span>
          <button type="button" aria-label={t.close} onClick={closeProfile}>
            <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
              <path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <Competition section={section} profile={profile} />
      </div>
    </dialog>
  );
}

function RecordView({ entry, section, rounds, shield, waiting, published, profile, delayed }: {
  entry: Entry; section: Section; rounds: EventRound[]; shield: boolean; waiting: number; published?: Published; profile?: Profile; delayed?: string;
}) {
  const t = useT();
  const lang = useStore(s => s.settings.lang);
  const day = format(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const { startOf } = useProgramme();
  const player = entry.player;
  const boards = useEvent(s => s.boards);
  const games = entry.games;
  const link = entry.seed && officialURL(section, entry.seed);
  const counts = [1, 0.5, 0].map(p => games.filter(g => g.points === p).length);
  const ranked = !!(published && entry.seed);
  const through = ranked ? published!.round : 0;
  const recent = games.filter(g => g.round.n > through && g.points !== undefined);
  const complete = recent.length > 0 && recent.every((g, i) => g.round.n === through + i + 1);
  const liveTotal = complete && (section.phase === 'rapid' || section.phase === 'blitz')
    ? recent.reduce((sum, g) => sum + g.points!, ranked ? entry.points : 0) : undefined;
  const visibleRounds = profile
    ? rounds.filter(r => r.finished || r.ongoing || games.some(g => g.round.n === r.n)).reverse()
    : rounds;
  const source = link && <a className="tour-source" href={link} target="_blank" rel="noreferrer">{t.playerSheet} ↗</a>;
  return (
    <>
      {!profile && <div className="tour-line">
        <button type="button" className="text-action" onClick={() => showResults()}>← {t.backStandings}</button>
        {source}
      </div>}
      <div className="record-title">
        <div>
          <h2 className="list-title">{fedFlag(player.fed)} {nameOf(player)}{trustedId(player) && <Star player={player} where="list" />}</h2>
          <p>{[profile ? player.title : sectionName(section, t), player.fed, entry.rating && 'Elo ' + entry.rating].filter(Boolean).join(' · ')}</p>
        </div>
        {!shield && (ranked || liveTotal !== undefined) && <div className="official-total">
          <b>{liveTotal === undefined && '#' + entry.rank + ' · '}{formatPoints(liveTotal ?? entry.points)} {t.pointUnit}</b>
          <span>{ranked
            ? t.officialAfter.replace('{n}', String(through)) + (liveTotal === undefined ? '' : ' · #' + entry.rank)
            : t.broadcastTotals}</span>
        </div>}
      </div>
      {!shield && !waiting && <div className="record-stats" aria-label={t.broadcastTotals}>
        {[t.winLabel, t.drawLabel, t.lossLabel].map((word, i) => <span key={word}><b>{counts[i]}</b> {word}</span>)}
      </div>}
      <div className="tour-line">
        <h3>{profile ? t.profileGames : t.resultsTitle}</h3>
        <span className="muted small">{t.localTime}</span>
      </div>
      {waiting > 0 && <p className="tour-help" role="status">{t.readRounds}</p>}
      <div className="tour-table">
        <div className="record-row tour-label"><span>{t.rounds}</span><span>{t.versus}</span><span className="record-elo">Elo</span><span>{t.roundResult}</span></div>
        {visibleRounds.map(round => {
          const g = games.find(x => x.round.n === round.n);
          const ready = round.parts.every(p => boards[p.roundId]);
          const at = startOf(round);
          const first = (
            <span className="record-when">
              <b>{roundName(section, round, t)}</b>
              {g && <span className="record-board">{boardName(g.board, t)}</span>}
              {at && <small>{day.format(at)}</small>}
            </span>
          );
          if (!g) return (
            <div key={round.n} className="record-row idle">
              {first}<span>{!ready && (round.finished || round.ongoing) ? t.loading : round.finished || round.ongoing ? t.unreported : t.awaitDraw}</span>
            </div>
          );
          const { board, side, points } = g;
          const opponent = side === 'white' ? board.black : board.white;
          const elo = gameRating(opponent, section, published);
          const held = board.id === delayed || isHeldBack(board.id, useStore.getState());
          const result = held ? t.heldBack : points === 1 ? t.winGame : points === 0 ? t.lostGame : points === 0.5 ? t.drawnGame
            : stateOf(board) === 'live' ? t.liveShort : t.notBegun;
          return (
            <button className="record-row" type="button" key={round.n} aria-current={profile?.gameId === board.id ? 'true' : undefined}
              onClick={() => {
                if (profile) closeProfile();
                goTo(board, trustedId(player) ? player.id : undefined);
              }}
              aria-label={[roundName(section, round, t), boardName(board, t), side === 'white' ? t.white : t.black, displayName(opponent), elo && 'Elo ' + elo, result, t.viewGames].filter(Boolean).join(', ')}>
              {first}
              <span className="opponent">
                <b>{displayName(opponent)}</b>
                {elo && <span className="inline-elo">Elo {elo}</span>}
                <small><i className={'dot ' + side} />{side === 'white' ? t.white : t.black}{profile?.gameId === board.id ? ' · ' + t.shownGame : ''}</small>
              </span>
              <span className="record-elo">{elo ?? '–'}</span>
              <span className={'game-outcome ' + (points === 1 ? 'won' : points === 0 ? 'lost' : points === 0.5 ? 'drawn' : !held && stateOf(board) === 'live' ? 'live-dot' : '')}>{result} <i aria-hidden="true">›</i></span>
            </button>
          );
        })}
      </div>
      {profile && <div className="tour-line profile-foot">
        <button type="button" className="text-action" onClick={() => { closeProfile(); showResults(undefined, section.id); }}>
          {t.navStandings} →
        </button>
        {source}
      </div>}
    </>
  );
}

export function StandingsView() {
  const t = useT();
  const { sections, tours, sectionId, failed } = useEvent();
  const now = useNow(20_000);
  const shown = shownRound({ sections, tours, sectionId }, now);
  if (!shown) return <section className="list-view"><p className="empty">{failed ? t.loadError : t.loading}</p></section>;
  return <Competition key={shown.section.id} section={shown.section} />;
}

function Competition({ section, profile }: { section: Section; profile?: Profile }) {
  const t = useT();
  const { boards, extra, tours, resultPlayer: selectedPlayer } = useEvent();
  const resultPlayer = profile?.player ?? selectedPlayer;
  const delayed = useStore(s => s.settings.delaySec && !s.resultVisible && s.roundId &&
    boards[s.roundId]?.some(b => b.id === s.gameId && b.result !== '*') ? s.gameId : undefined);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'tur' | 'stars'>('all');
  const [officialOnly, setOfficialOnly] = useState(true);
  const starred = useFavourites(s => s.players);
  const full = useFavourites(s => s.full);
  const shield = useStore(s => s.settings.spoilerShield);
  const paused = useStore(s => s.paused ? s.gameId : undefined);
  const published = usePublished(section.id);
  const rounds = useMemo(() => roundsOf(section, tours), [section, tours]);
  const players = useMemo(() => [...(istanbul ? ROSTER : []), ...Object.values(extra)], [extra]);
  const list = useMemo(() => standings(section, rounds, boards, players, published, officialOnly || !!resultPlayer,
    id => shield || id === paused || id === delayed || isHeldBack(id, useStore.getState())),
  [section, rounds, boards, players, published, officialOnly, resultPlayer, shield, paused, delayed]);
  const hide = shield || list.shield;
  const selected = resultPlayer && (list.all.get(resultPlayer.id) ?? list.entries.find(e => e.player.name === resultPlayer.name && e.player.fed === resultPlayer.fed));
  const link = officialURL(section);
  const filtered = list.entries.filter(e => filter === 'all' || (filter === 'tur' ? e.player.fed === 'TUR' : starred.some(p => p.id === e.player.id)));
  const found = new Set(searchPlayers(query, filtered.map(e => e.player)));
  const visible = filtered.filter(e => found.has(e.player));
  const filters = [['all', t.filterAll], ['tur', t.countryFilter], ['stars', t.followedResults]] as const;
  const ranking = list.ranked && !hide;
  const status = hide ? t.rankingHidden : list.waiting ? t.readRounds :
    list.official ? t.standingsInfo : ranking ? t.provisional : !list.played.length ? t.startList : t.broadcastTotals;
  const displayRound = published && t.officialAfter.replace('{n}', String(published.round));
  const selectedRound = list.played.at(-1);
  // Official totals can lag behind the round already being played.
  const seatedRound = currentRound(rounds, Date.now());
  const tableTitle = list.official && !hide ? displayRound : selectedRound && roundName(section, selectedRound, t);

  return (
    <section className={profile ? "profile-view tour-view" : "list-view tour-view"} aria-label={t.navStandings}>
      {resultPlayer ? (
        <RecordView profile={profile} delayed={delayed} section={section} rounds={rounds} shield={hide} published={published} waiting={list.waiting}
          entry={selected ?? { player: resultPlayer, games: [], win: 0, draw: 0, loss: 0, points: 0, active: false }} />
      ) : (
        <>
          <div className="tour-line">
            <h2 className="list-title">{sectionName(section, t)} {tableTitle && <span>{tableTitle}</span>}</h2>
            {link && <a className="tour-source" href={link} target="_blank" rel="noreferrer">{t.rankingSource} ↗</a>}
          </div>
          <div className="list-bar">
            <SectionPicker section={section} />
            <button type="button" className="text-action" onClick={() => useStore.getState().setView('schedule')}>{t.schedule} →</button>
          </div>
          {published && !hide && <div className="rank-switch" role="group" aria-label={t.navStandings}>
            <button type="button" aria-pressed={officialOnly} onClick={() => setOfficialOnly(true)}>{t.officialRank}</button>
            <button type="button" aria-pressed={!officialOnly} onClick={() => setOfficialOnly(false)}>{t.liveScore}</button>
          </div>}
          <div className="list-bar">
            <SearchField where="standings" value={query} onChange={setQuery} found={visible.length} />
            <div className="seg" role="group" aria-label={t.playerCol}>
              {filters.map(([key, label]) =>
                <button type="button" key={key} className={filter === key ? 'active' : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
            </div>
          </div>
          <div className="tour-line">
            <p className="tour-help" role="status">{status}</p>
            <span className="count">{visible.length} / {list.entries.length}</span>
          </div>
          {full && <p className="tour-help" role="status">{t.favouritesFull.replace('{max}', String(MAX_FAVOURITES))}</p>}
          {!visible.length ? <p className="empty">{list.waiting ? t.readRounds : filter === 'stars' ? t.noFavHere : query ? t.noPlayerFound : t.noGamesYet}</p> :
            <div className="tour-table ranking">
              <div className="rank-grid tour-label">
                <span>#</span><span>{t.playerCol}</span><span className="rank-rating">Elo</span>
                <abbr title={[t.winLabel, t.drawLabel, t.lossLabel].join(' / ')}>{t.wdl}</abbr>
                <span>{t.pointsCol}</span>
              </div>
              {visible.map(e => {
                const name = nameOf(e.player);
                const seat = e.games.find(g => g.round.n === seatedRound?.n);
                const played = e.win + e.draw + e.loss;
                const record = !hide && !list.waiting && (!list.official || played === published?.round);
                return (
                  <div key={e.player.id} className="rank-line">
                    <button type="button" className="rank-grid" onClick={() => showResults(e.player)}
                      title={t.playerResults.replace('{name}', name)}>
                      <span className="rank-no">{ranking ? e.rank : '–'}</span>
                      <span className="rank-who">
                        <span className="rank-flag" aria-hidden="true">{fedFlag(e.player.fed)}</span>
                        <span><b>{name}</b><small>
                          {[e.player.title, e.player.fed].filter(Boolean).join(' ')}
                          {e.rating && <span className="mini-elo"> · {e.rating}</span>}
                          {e.active && !hide && <span className="live-dot">{t.liveShort}</span>}
                        </small>
                        {seat && <span className="rank-seat">{pairingName(roundName(section, seat.round, t), seat.board, t)}</span>}
                        </span>
                      </span>
                      <span className="rank-rating">{e.rating || '–'}</span>
                      <span className="record-numbers" aria-label={record ? [e.win + ' ' + t.winLabel, e.draw + ' ' + t.drawLabel, e.loss + ' ' + t.lossLabel].join(', ') : undefined}>
                        {record ? [e.win, e.draw, e.loss].join('–') : '–'}
                      </span>
                      <strong>{ranking ? formatPoints(e.points) : '–'}</strong>
                    </button>
                    {trustedId(e.player) && <Star player={e.player} where="list" />}
                  </div>
                );
              })}
            </div>}
        </>
      )}
    </section>
  );
}
