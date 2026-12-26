import { showResults } from '../eventStore';
import { IS_MATCH } from '../config';
import { useBoardStart } from '../useProgramme';
import { useFavourites } from '../favourites';
import { useNow, useT } from '../hooks';
import { formatCountdown } from '../lib/format';
import { useStore, type View } from '../store';
import { useFirstStart } from './EventViews';
import { GamesDrawer, MatchStrip } from './GamesMenu';

/** Outlines of the event views, for the bar at the bottom of a phone. */
const ICONS: Record<View, React.ReactNode> = {
  live: <path d="M4 4h16v16H4zM12 4v16M4 12h16" />,
  games: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  standings: <path d="M4 19h16M5 16V9h4v7m1 0V4h4v12m1 0v-5h4v5" />,
  schedule: <path d="M4 6h16v14H4zM8 4v4m8-4v4M4 10h16M8 14h2m4 0h2M8 17h2" />,
  turkish: <path d="M6 21V4M6 5h12l-3 4 3 4H6" />,
  favourites: <path d="M12 3.600l2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800L3.600 9.700l5.800-.800z" />,
};

/** The views of an event. The broadcast goes on whichever is open. */
export function ViewNav({ bottom = false }: { bottom?: boolean }) {
  const t = useT();
  const view = useStore(s => s.view);
  const setView = useStore(s => s.setView);
  const stars = useFavourites(s => s.players.length);
  const items: [View, string][] = [
    ['live', t.navBoard],
    ['games', t.navGames],
    ['turkish', bottom ? t.navTurkishShort : t.navTurkish],
    ['favourites', t.navFavourites],
    ['standings', t.navStandings],
    ['schedule', t.schedule],
  ];
  return (
    <nav className={bottom ? 'bottomnav' : 'viewnav'} aria-label={t.views}>
      {items.map(([id, label]) => (
        <button key={id} aria-label={label} type="button" className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => id === 'standings' && view === id ? showResults() : setView(id)}>
          {bottom && (
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false">
              {ICONS[id]}
            </svg>
          )}
          <span className="nav-long">{label}</span>
          {bottom && <span className="nav-short">{id === 'standings' ? t.shortRank : id === 'schedule' ? t.shortDay : id === 'favourites' ? t.shortStar : label}</span>}
          {id === 'favourites' && stars > 0 && <i className="nav-count">{stars}</i>}
        </button>
      ))}
    </nav>
  );
}

/** Until the first round of an event starts. */
function UntilFirst() {
  const t = useT();
  const first = useFirstStart();
  if (!first) return null;
  return (
    <span className="pill soon">
      <span className="lbl">{t.startsIn}</span> <b>{formatCountdown(first - Date.now(), t.dayLetter)}</b>
    </span>
  );
}

/** `squares`: there is room for one square per game in the bar. Without them the full list is one button away. */
export function Header({ squares = false }: { squares?: boolean }) {
  const t = useT();
  const lang = useStore(s => s.settings.lang);
  const setSetting = useStore(s => s.setSetting);
  const rounds = useStore(s => s.rounds);
  const roundId = useStore(s => s.roundId);
  const revealed = useStore(s => s.revealed);
  const resultVisible = useStore(s => s.resultVisible);
  const paused = useStore(s => s.paused);

  const words = (IS_MATCH ? t.title : t.eventTitle).split(' ');
  const titleHalves = [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')];
  const roundIdx = rounds.findIndex(r => r.id === roundId);
  const round = rounds[roundIdx];
  const startsAt = useBoardStart();
  const waiting = revealed === 0 && !resultVisible;
  const now = useNow(1000, waiting);

  let status: React.ReactNode = null;
  if (!IS_MATCH && !roundId) status = <UntilFirst />;
  else if (paused) status = <span className="pill paused">⏸ {t.pausedPill}</span>;
  else if (resultVisible) status = <span className="pill done">{t.finished}</span>;
  else if (revealed > 0)
    status = (
      <span className="pill live">
        <i className="pulse" />
        {t.live}
      </span>
    );
  else if (startsAt && startsAt > now)
    status = (
      <span className="pill soon">
        <span className="lbl">{t.startsIn}</span> <b>{formatCountdown(startsAt - now, t.dayLetter)}</b>
      </span>
    );
  else if (round) status = <span className="pill soon">{t.startingSoon}</span>;

  return (
    <header className="top">
      {IS_MATCH && <GamesDrawer compact={squares} />}
      <div className="brand">
        {/* The site's own mark: a knight, drawn for it. */}
        <svg className="logo" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <rect className="logo-tile" width="64" height="64" rx="14" />
          <path
            className="logo-piece"
            d="M20 49c.4-8.500 4.600-13 10.200-18.200c-2.600.2-4.300 2.900-8.300 3.600c-3.200.6-6-1.300-5.400-4.400c.9-4.600 6.300-8.300 9.500-13.800c-.4-2.300-.3-4.400.4-6.400c2.200 1 3.900 2.400 5 4.200c9.900 1 15.600 9.200 15.600 19.600c0 5.900-1.600 10.400-1.900 15.400zM16 51.500h32a1.500 1.500 0 0 1 1.500 1.500v2H14.500v-2a1.500 1.500 0 0 1 1.500-1.500z"
          />
          <circle className="logo-tile" cx="27.200" cy="22.400" r="1.700" />
        </svg>
        <div>
          {/* Two halves that each stay whole: on a short bar the title breaks between them and nowhere else. */}
          <h1>
            <span>{titleHalves[0]}</span> <span>{titleHalves[1]}</span>
          </h1>
          <p>{IS_MATCH ? t.location : t.eventLocation}</p>
        </div>
      </div>

      {IS_MATCH ? <MatchStrip squares={squares} /> : <ViewNav />}

      <div className="top-right">
        {status}
        <button className="lang" onClick={() => setSetting('lang', lang === 'tr' ? 'en' : 'tr')} aria-label={t.language}>
          {lang === 'tr' ? 'EN' : 'TR'}
        </button>
      </div>
    </header>
  );
}
