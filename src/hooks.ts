import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { STRINGS, type Strings } from './i18n';
import { cachedEval, cancelEval, requestEval, scoresVersion, subscribeScores, type EvalResult } from './lib/engine';
import { useStore } from './store';

export const useT = (): Strings => STRINGS[useStore(s => s.settings.lang)];

/** Re-renders the caller on an interval; used by clocks and countdowns only. */
export const useNow = (intervalMs: number, active = true): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, active]);
  return now;
};

/** Live evaluation of a position (cloud first, local engine as fallback). */
export const useEval = (fen: string | undefined, enabled: boolean): EvalResult | undefined => {
  const lines = useStore(s => s.settings.engineLines);
  const [result, setResult] = useState<EvalResult | undefined>(() => (fen ? cachedEval(fen, lines) : undefined));
  useEffect(() => {
    if (!fen || !enabled) {
      setResult(undefined);
      return;
    }
    setResult(cachedEval(fen, lines));
    // Small debounce so stepping quickly through moves does not fire a request per move.
    const id = window.setTimeout(() => requestEval(fen, setResult, { useLocal: true, multiPv: lines }), 120);
    return () => {
      window.clearTimeout(id);
      cancelEval();
    };
  }, [fen, enabled, lines]);
  return result && result.fen === fen ? result : undefined;
};

// The wider iPhones can cross the desktop breakpoint on rotation. Match the mobile CSS.
export const useIsMobile = (): boolean => useMedia('(max-width: 900px), (max-width: 1024px) and (max-height: 540px)');

/** Re-renders the caller whenever a new position score is stored. */
export const useScoresVersion = (): number => useSyncExternalStore(subscribeScores, scoresVersion);

/** Follows a CSS media query. */
export const useMedia = (query: string): boolean => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
};

/**
 * Gives the keyboard back to the page when the viewer presses anywhere on it.
 *
 * A click in the video hands the keyboard to the video's frame: arrow keys
 * then seek the video and never reach the board. A press on the page would
 * normally take the keyboard back, but the board cancels the press it
 * receives (it handles the drag itself), so the browser leaves the focus
 * where it was, in the frame. Any press the page sees is outside the frame,
 * so that is the moment to take the focus out of it. The press itself goes
 * on as usual: a button is still pressed, a piece is still picked up.
 */
export const useKeyboardBackFromFrames = (): void => {
  useEffect(() => {
    const reclaim = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLIFrameElement)) return;
      active.blur();
      window.focus();
    };
    // while the event travels down, before the board has had it
    window.addEventListener('pointerdown', reclaim, true);
    return () => window.removeEventListener('pointerdown', reclaim, true);
  }, []);
};

/** Three columns: win chance, guessing and time beside the board on the left, the broadcast and the tabs on the right. */
export const WIDE_LAYOUT = '(min-width: 1180px)';
/** Room in the top bar for one square per game. */
export const GAME_SQUARES = '(min-width: 1280px)';

/** Keeps the active one of a row that scrolls sideways in sight, without moving the page. */
export const useActiveInView = <T extends HTMLElement>(active: unknown): React.RefObject<T | null> => {
  const row = useRef<T>(null);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('.active');
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [active]);
  return row;
};

/** Every view keeps its own place on the page: a list is found again where it was left. The board starts at the top. */
export const useScrollPerView = (view: string): void => {
  const places = useRef<Record<string, number>>({});
  // A portrait scroll offset can put the clocks and stream off screen after rotation.
  const sideways = useMedia('(orientation: landscape) and (min-width: 500px) and (max-width: 1024px) and (max-height: 540px)');
  const layout = view === 'live' && sideways ? 'landscape' : 'default';
  useLayoutEffect(() => {
    window.scrollTo(0, view === 'live' ? 0 : (places.current[view] ?? 0));
    const remember = () => {
      places.current[view] = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [view, layout]);
};
